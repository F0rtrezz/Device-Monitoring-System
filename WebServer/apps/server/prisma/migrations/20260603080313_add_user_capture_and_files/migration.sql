-- CreateEnum
CREATE TYPE "CaptureStatus" AS ENUM ('PENDING', 'READY', 'EXPIRED');

-- CreateEnum
CREATE TYPE "UserFileCategory" AS ENUM ('VIDEO', 'GAMBAR', 'DOKUMEN');

-- CreateTable
CREATE TABLE "UserCaptureSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CaptureStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserCaptureSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserLocation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "captureSessionId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserFile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "captureSessionId" TEXT NOT NULL,
    "category" "UserFileCategory" NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "storagePath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserCaptureSession_userId_createdAt_idx" ON "UserCaptureSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "UserLocation_captureSessionId_createdAt_idx" ON "UserLocation"("captureSessionId", "createdAt");

-- CreateIndex
CREATE INDEX "UserFile_captureSessionId_createdAt_idx" ON "UserFile"("captureSessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "UserCaptureSession" ADD CONSTRAINT "UserCaptureSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLocation" ADD CONSTRAINT "UserLocation_captureSessionId_fkey" FOREIGN KEY ("captureSessionId") REFERENCES "UserCaptureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLocation" ADD CONSTRAINT "UserLocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFile" ADD CONSTRAINT "UserFile_captureSessionId_fkey" FOREIGN KEY ("captureSessionId") REFERENCES "UserCaptureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFile" ADD CONSTRAINT "UserFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
