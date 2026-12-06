import multer from 'multer';
import path from 'node:path';
import { AppError } from './errorHandler.js';

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/octet-stream', // Some browsers send octet-stream; magic byte check still enforces %PDF-
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.pdf') {
      cb(new AppError('Only PDF (.pdf) resume files are supported', 400, 'UNSUPPORTED_FILE_TYPE'));
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(
        new AppError(
          `Unsupported MIME type (${file.mimetype}). Please upload a valid PDF resume.`,
          400,
          'UNSUPPORTED_MIME_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const uploadResumeMiddleware = upload.single('resume');

