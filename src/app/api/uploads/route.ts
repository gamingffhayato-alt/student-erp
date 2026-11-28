import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { withAuth } from "@/lib/auth/guards";
import { apiSuccess, BadRequestError } from "@/lib/utils/api-response";
import { MAX_UPLOAD_SIZE_BYTES, UPLOAD_ROOT_DIR } from "@/lib/services/uploads";

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".txt",
  ".md",
  ".csv",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".zip",
]);

export const POST = withAuth(
  async (request) => {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new BadRequestError("No file provided under 'file' form field");
    }

    if (file.size <= 0) {
      throw new BadRequestError("Uploaded file is empty");
    }

    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      throw new BadRequestError("File exceeds maximum allowed size of 10 MB");
    }

    const originalName = path.basename(file.name || "attachment");
    const ext = path.extname(originalName).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new BadRequestError(
        `File type '${ext || "unknown"}' is not permitted. Allowed: PDF, Office docs, images, text, CSV, ZIP.`
      );
    }

    const safeBase = originalName
      .replace(ext, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 48);
    const fileKey = `${crypto.randomUUID()}-${safeBase || "file"}${ext}`;

    await mkdir(UPLOAD_ROOT_DIR, { recursive: true });
    const bytes = new Uint8Array(await file.arrayBuffer());
    await writeFile(path.join(UPLOAD_ROOT_DIR, fileKey), bytes);

    return apiSuccess(
      {
        fileKey,
        fileUrl: `/api/uploads/${fileKey}`,
        fileName: originalName,
        fileType: file.type || "application/octet-stream",
        fileSizeBytes: file.size,
      },
      undefined,
      201
    );
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"] }
);
