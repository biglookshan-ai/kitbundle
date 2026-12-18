CREATE TABLE "WorkspaceWriteLease" (
  "key" TEXT NOT NULL,
  "owner" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkspaceWriteLease_pkey" PRIMARY KEY ("key")
);
