-- Add UNKNOWN value to StartupStage in its own committed migration
ALTER TYPE "StartupStage" ADD VALUE IF NOT EXISTS 'UNKNOWN';
