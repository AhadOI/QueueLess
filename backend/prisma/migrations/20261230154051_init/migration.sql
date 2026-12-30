-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'STAFF', 'ADMIN');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('ADMIN', 'STAFF');

-- CreateEnum
CREATE TYPE "OrganisationType" AS ENUM ('HOSPITAL', 'BANK', 'EDUCATION', 'GOVERNMENT', 'SALON', 'LABORATORY', 'SERVICE_CENTRE', 'OTHER');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('OPEN', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "CounterStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "TokenStatus" AS ENUM ('WAITING', 'CALLED', 'SERVING', 'COMPLETED', 'SKIPPED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "JoiningType" AS ENUM ('REMOTE', 'WALK_IN');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('TOKEN_CREATED', 'POSITION_UPDATE', 'TURN_APPROACHING', 'TOKEN_CALLED', 'TOKEN_RECALLED', 'TOKEN_SERVING', 'TOKEN_COMPLETED', 'TOKEN_SKIPPED', 'TOKEN_CANCELLED', 'TOKEN_NO_SHOW', 'QUEUE_PAUSED', 'QUEUE_RESUMED', 'QUEUE_CLOSED', 'QUEUE_OPENED', 'GENERAL');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'PUSH');

-- CreateEnum
CREATE TYPE "QueueEventType" AS ENUM ('TOKEN_JOINED', 'TOKEN_CALLED', 'TOKEN_RECALLED', 'TOKEN_SERVING', 'TOKEN_COMPLETED', 'TOKEN_SKIPPED', 'TOKEN_CANCELLED', 'TOKEN_NO_SHOW', 'QUEUE_CREATED', 'QUEUE_UPDATED', 'QUEUE_OPENED', 'QUEUE_PAUSED', 'QUEUE_RESUMED', 'QUEUE_CLOSED', 'COUNTER_OPENED', 'COUNTER_CLOSED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "organisation_type" "OrganisationType" NOT NULL DEFAULT 'OTHER',
    "address" TEXT,
    "city" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "logo_url" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "operating_hours" JSONB,
    "enforce_operating_hours" BOOLEAN NOT NULL DEFAULT false,
    "allow_customer_cancel" BOOLEAN NOT NULL DEFAULT true,
    "staff_can_cancel" BOOLEAN NOT NULL DEFAULT true,
    "approaching_threshold" INTEGER NOT NULL DEFAULT 3,
    "display_announcement" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organisation_members" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "role" "MemberRole" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organisation_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "average_service_time" INTEGER NOT NULL DEFAULT 5,
    "remote_joining_enabled" BOOLEAN NOT NULL DEFAULT true,
    "walk_in_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queues" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "token_prefix" TEXT NOT NULL,
    "max_capacity" INTEGER,
    "status" "QueueStatus" NOT NULL DEFAULT 'CLOSED',
    "operating_day" TEXT,
    "next_token_number" INTEGER NOT NULL DEFAULT 1,
    "operating_hours" JSONB,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counters" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CounterStatus" NOT NULL DEFAULT 'CLOSED',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "current_token_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counter_queues" (
    "counter_id" UUID NOT NULL,
    "queue_id" UUID NOT NULL,

    CONSTRAINT "counter_queues_pkey" PRIMARY KEY ("counter_id","queue_id")
);

-- CreateTable
CREATE TABLE "counter_assignments" (
    "id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "staff_user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "counter_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tokens" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "queue_id" UUID NOT NULL,
    "customer_id" UUID,
    "guest_name" TEXT,
    "guest_phone" TEXT,
    "counter_id" UUID,
    "served_by_user_id" UUID,
    "sequence" INTEGER NOT NULL,
    "token_number" TEXT NOT NULL,
    "operating_day" TEXT NOT NULL,
    "status" "TokenStatus" NOT NULL DEFAULT 'WAITING',
    "joining_type" "JoiningType" NOT NULL DEFAULT 'REMOTE',
    "recall_count" INTEGER NOT NULL DEFAULT 0,
    "cancel_reason" TEXT,
    "approaching_notified" BOOLEAN NOT NULL DEFAULT false,
    "last_notified_ahead" INTEGER,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "called_at" TIMESTAMP(3),
    "service_started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "skipped_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_id" UUID,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queue_events" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "queue_id" UUID,
    "token_id" UUID,
    "counter_id" UUID,
    "staff_user_id" UUID,
    "event_type" "QueueEventType" NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "queue_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "organisations_slug_key" ON "organisations"("slug");

-- CreateIndex
CREATE INDEX "organisations_organisation_type_idx" ON "organisations"("organisation_type");

-- CreateIndex
CREATE INDEX "organisations_city_idx" ON "organisations"("city");

-- CreateIndex
CREATE INDEX "organisation_members_organisation_id_role_idx" ON "organisation_members"("organisation_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "organisation_members_user_id_organisation_id_key" ON "organisation_members"("user_id", "organisation_id");

-- CreateIndex
CREATE INDEX "services_organisation_id_is_active_idx" ON "services"("organisation_id", "is_active");

-- CreateIndex
CREATE INDEX "queues_organisation_id_status_idx" ON "queues"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "queues_service_id_idx" ON "queues"("service_id");

-- CreateIndex
CREATE UNIQUE INDEX "counters_current_token_id_key" ON "counters"("current_token_id");

-- CreateIndex
CREATE UNIQUE INDEX "counters_organisation_id_name_key" ON "counters"("organisation_id", "name");

-- CreateIndex
CREATE INDEX "counter_queues_queue_id_idx" ON "counter_queues"("queue_id");

-- CreateIndex
CREATE INDEX "counter_assignments_staff_user_id_idx" ON "counter_assignments"("staff_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "counter_assignments_counter_id_staff_user_id_key" ON "counter_assignments"("counter_id", "staff_user_id");

-- CreateIndex
CREATE INDEX "tokens_queue_id_operating_day_status_sequence_idx" ON "tokens"("queue_id", "operating_day", "status", "sequence");

-- CreateIndex
CREATE INDEX "tokens_customer_id_status_idx" ON "tokens"("customer_id", "status");

-- CreateIndex
CREATE INDEX "tokens_counter_id_status_idx" ON "tokens"("counter_id", "status");

-- CreateIndex
CREATE INDEX "tokens_organisation_id_joined_at_idx" ON "tokens"("organisation_id", "joined_at");

-- CreateIndex
CREATE UNIQUE INDEX "tokens_queue_id_operating_day_sequence_key" ON "tokens"("queue_id", "operating_day", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "tokens_queue_id_operating_day_token_number_key" ON "tokens"("queue_id", "operating_day", "token_number");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "queue_events_organisation_id_created_at_idx" ON "queue_events"("organisation_id", "created_at");

-- CreateIndex
CREATE INDEX "queue_events_queue_id_created_at_idx" ON "queue_events"("queue_id", "created_at");

-- CreateIndex
CREATE INDEX "queue_events_staff_user_id_created_at_idx" ON "queue_events"("staff_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "organisation_members" ADD CONSTRAINT "organisation_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organisation_members" ADD CONSTRAINT "organisation_members_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queues" ADD CONSTRAINT "queues_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queues" ADD CONSTRAINT "queues_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counters" ADD CONSTRAINT "counters_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counters" ADD CONSTRAINT "counters_current_token_id_fkey" FOREIGN KEY ("current_token_id") REFERENCES "tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counter_queues" ADD CONSTRAINT "counter_queues_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counter_queues" ADD CONSTRAINT "counter_queues_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "queues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counter_assignments" ADD CONSTRAINT "counter_assignments_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counter_assignments" ADD CONSTRAINT "counter_assignments_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "queues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_served_by_user_id_fkey" FOREIGN KEY ("served_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "queues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Hand-written integrity rules (Prisma cannot express these declaratively)
-- -----------------------------------------------------------------------------

-- A registered customer may hold at most ONE active token per queue.
-- (Application logic checks this too, but the database is the final guard
-- against double-clicks and concurrent requests.)
CREATE UNIQUE INDEX "tokens_one_active_per_customer_per_queue"
  ON "tokens" ("queue_id", "customer_id")
  WHERE "customer_id" IS NOT NULL
    AND "status" IN ('WAITING', 'CALLED', 'SERVING', 'SKIPPED');

-- Sanity checks on configuration values.
ALTER TABLE "services" ADD CONSTRAINT "services_avg_time_positive" CHECK ("average_service_time" > 0);
ALTER TABLE "queues" ADD CONSTRAINT "queues_capacity_positive" CHECK ("max_capacity" IS NULL OR "max_capacity" > 0);
ALTER TABLE "queues" ADD CONSTRAINT "queues_next_token_positive" CHECK ("next_token_number" > 0);
