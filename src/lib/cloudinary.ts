import crypto from "node:crypto";

/**
 * Cloudinary Free Tier Upload Helper (25 monthly credits, no card required).
 * Handles EFT Proof-of-Payment screenshots & Lookbook nail photos.
 */

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

export async function uploadImageToCloudinary(params: {
  fileDataUri: string; // e.g. "data:image/jpeg;base64,..."
  folder: "nail-salon/pop" | "nail-salon/lookbook" | "nail-salon/inspo";
  publicIdPrefix?: string;
}): Promise<{ secureUrl: string; publicId: string }> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    // Local demo fallback: return the data URI directly if small, or placeholder URL
    return {
      secureUrl: params.fileDataUri.slice(0, 120000),
      publicId: `demo_${Date.now()}`,
    };
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const publicId = `${params.publicIdPrefix ?? "upload"}_${Date.now()}`;
  const signaturePayload = `folder=${params.folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(signaturePayload).digest("hex");

  const form = new FormData();
  form.append("file", params.fileDataUri);
  form.append("api_key", apiKey);
  form.append("timestamp", timestamp);
  form.append("folder", params.folder);
  form.append("public_id", publicId);
  form.append("signature", signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
    { method: "POST", body: form }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { secure_url: string; public_id: string };
  return { secureUrl: data.secure_url, publicId: data.public_id };
}
