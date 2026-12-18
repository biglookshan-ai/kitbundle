-- CreateTable
CREATE TABLE "WorkspaceMember" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "larkId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "avatar" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'pending',
    "pagesJson" TEXT NOT NULL DEFAULT '["offers","gifts","packing","history","notifications"]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceEvent" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "outcome" TEXT NOT NULL,
    "detailJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceNotice" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "eventId" TEXT,
    "kind" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'info',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "path" TEXT NOT NULL DEFAULT '/app',
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceReceipt" (
    "noticeId" TEXT NOT NULL,
    "larkId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceReceipt_pkey" PRIMARY KEY ("noticeId","larkId")
);

-- CreateTable
CREATE TABLE "WorkspaceSettings" (
    "shop" TEXT NOT NULL,
    "rulesJson" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceSettings_pkey" PRIMARY KEY ("shop")
);

-- CreateTable
CREATE TABLE "BundleDisplay" (
    "shop" TEXT NOT NULL,
    "ownerProductId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "displayProductId" TEXT NOT NULL,
    "ownerHandle" TEXT NOT NULL,
    "displayHandle" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BundleDisplay_pkey" PRIMARY KEY ("shop","ownerProductId","groupId","displayProductId")
);

-- CreateTable
CREATE TABLE "ProductPacking" (
    "shop" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL DEFAULT '',
    "valueJson" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductPacking_pkey" PRIMARY KEY ("shop","productId","variantId")
);

-- CreateIndex
CREATE INDEX "WorkspaceMember_shop_role_idx" ON "WorkspaceMember"("shop", "role");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceMember_shop_larkId_key" ON "WorkspaceMember"("shop", "larkId");

-- CreateIndex
CREATE INDEX "WorkspaceEvent_shop_createdAt_idx" ON "WorkspaceEvent"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "WorkspaceEvent_shop_actorId_createdAt_idx" ON "WorkspaceEvent"("shop", "actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceNotice_eventId_key" ON "WorkspaceNotice"("eventId");

-- CreateIndex
CREATE INDEX "WorkspaceNotice_shop_resolved_createdAt_idx" ON "WorkspaceNotice"("shop", "resolved", "createdAt");

-- CreateIndex
CREATE INDEX "WorkspaceReceipt_shop_larkId_idx" ON "WorkspaceReceipt"("shop", "larkId");

-- CreateIndex
CREATE INDEX "BundleDisplay_shop_displayProductId_idx" ON "BundleDisplay"("shop", "displayProductId");
