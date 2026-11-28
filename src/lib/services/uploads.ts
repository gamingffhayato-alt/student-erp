import path from "node:path";

export const UPLOAD_ROOT_DIR = path.join(process.cwd(), "storage", "uploads");
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
