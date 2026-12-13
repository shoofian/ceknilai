import { GoogleGenAI, Type } from '@google/genai';
import { parseFormalPhotoResult } from './avatarHelpers';

const MODEL_FALLBACKS = [
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
];

const FORMAL_PHOTO_PROMPT = `Periksa apakah gambar ini layak digunakan sebagai foto profil formal siswa sekolah (pas foto).
Berikan penilaian ketat namun wajar dalam JSON.

TERIMA (approved=true) HANYA JIKA seluruh syarat terpenuhi:
1. Ada tepat 1 wajah manusia nyata yang terlihat jelas menghadap ke depan (senyum sopan atau ekspresi netral diperbolehkan).
2. Wajah tidak terhalang (tidak memakai masker, kacamata hitam, tangan menutupi wajah, atau filter/stiker AR berat).
3. Posisi dan pose formal/semi-formal tegak (kepala dan bahu tampak jelas), berpakaian sopan (seragam sekolah, kemeja, atau pakaian rapi).
4. Latar belakang apa saja yang wajar (polos, studio, dinding rumah/kelas) diperbolehkan.

TOLAK (approved=false) JIKA ditemukan salah satu:
- Gambar bukan wajah manusia nyata (kartun, anime, meme, karakter game, hewan, pemandangan, tulisan, logo, atau gambar kosong/hitam).
- Terdapat lebih dari 1 orang (foto ramai-ramai / grup).
- Wajah terlalu buram, gelap gulita, terpotong parah, tampak samping penuh, atau membelakangi kamera.
- Memakai masker, kacamata hitam gelap, atau menutupi wajah.
- Pose santai/tidak formal (tiduran, menjulurkan lidah, pose tangan iseng/peace, miring ekstrem) atau pakaian tidak sopan.

Tuliskan alasan singkat dan ramah dalam Bahasa Indonesia (maksimal 1-2 kalimat) di field "reason".`;

const FORMAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    approved: {
      type: Type.BOOLEAN,
      description: 'True hanya jika seluruh syarat pas foto formal siswa terpenuhi.',
    },
    hasSingleClearFace: {
      type: Type.BOOLEAN,
      description: 'True jika tepat ada 1 wajah manusia nyata menghadap depan dan terlihat jelas.',
    },
    isFormalPose: {
      type: Type.BOOLEAN,
      description: 'True jika pose tegak formal/semi-formal tanpa gaya santai/iseng.',
    },
    isAppropriate: {
      type: Type.BOOLEAN,
      description: 'True jika berpakaian sopan dan bukan kartun/meme/stiker.',
    },
    reason: {
      type: Type.STRING,
      description: 'Alasan singkat dalam Bahasa Indonesia yang mudah dipahami siswa.',
    },
  },
  required: ['approved', 'hasSingleClearFace', 'isFormalPose', 'isAppropriate', 'reason'],
};

/**
 * Verifies uploaded student photo via Gemini Vision to ensure a single formal human portrait.
 */
export async function verifyFormalPortraitWithAI({ buffer, mimeType = 'image/webp' }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ok: true,
      approved: true,
      skipped: true,
      reason: 'Verifikasi AI belum dikonfigurasi.',
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const base64Data = Buffer.from(buffer).toString('base64');

    const reqContents = [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          { text: FORMAL_PHOTO_PROMPT },
        ],
      },
    ];

    let lastErr = null;
    for (const modelName of MODEL_FALLBACKS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: reqContents,
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: FORMAL_SCHEMA,
          },
        });

        const parsed = parseFormalPhotoResult(response?.text || '');
        return {
          ok: true,
          ...parsed,
          modelUsed: modelName,
        };
      } catch (err) {
        lastErr = err;
        const status = err?.status || err?.code;
        if (status === 404 || status === 429 || status === 503 || status === 500) {
          continue;
        }
        throw err;
      }
    }

    console.error('All Gemini vision models failed for formal photo verification:', lastErr);
    return {
      ok: false,
      transient: true,
      error: 'Layanan verifikasi foto formal sedang sibuk. Silakan coba lagi dalam beberapa detik.',
    };
  } catch (err) {
    console.error('Error in verifyFormalPortraitWithAI:', err);
    return {
      ok: false,
      transient: true,
      error: 'Layanan verifikasi foto formal sedang sibuk. Silakan coba lagi dalam beberapa detik.',
    };
  }
}
