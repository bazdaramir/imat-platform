-- Live EUR rate from navasan.tech (no API key).
ALTER TYPE "RateSource" ADD VALUE IF NOT EXISTS 'NAVASAN';
