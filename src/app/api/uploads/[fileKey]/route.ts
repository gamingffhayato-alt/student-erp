import { readFile } from "node:fs/promises";
import path from "node:path";
import { withAuth } from "@/lib/auth/guards";
import { BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { UPLOAD_ROOT_DIR } from "@/lib/services/uploads";

const SAFE_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".zip": "application/zip",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const GET = withAuth<{ fileKey: string }>(
  async (_request, context) => {
    const { fileKey } = await context.params;
    if (!SAFE_KEY_REGEX.test(fileKey) || fileKey.includes("..")) {
      throw new BadRequestError("Invalid file identifier");
    }

    const targetPath = path.resolve(UPLOAD_ROOT_DIR, fileKey);
    if (!targetPath.startsWith(path.resolve(UPLOAD_ROOT_DIR))) {
      throw new BadRequestError("Invalid file path");
    }

    let buffer: Buffer;
    try {
      buffer = await readFile(targetPath);
    } catch {
      throw new NotFoundError("Uploaded file was not found");
    }

    const ext = path.extname(fileKey).toLowerCase();
    const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${fileKey}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"] }
);
