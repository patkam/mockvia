# ADR 0001: stack และโครง repo เดียวกับ Probevia

สถานะ: เสนอ 2026-12-25

## บริบท

engine, แอป, CLI และ control-client ต้องใช้รูปแบบไฟล์และ matcher ชุดเดียวกัน และคนดูแลชุดเดียวกับ Probevia

## การตัดสินใจ

- monorepo ด้วย pnpm workspaces และ Turborepo: `apps/desktop`, `apps/engine-host` และ `packages/` schema, engine, proxy, importers, control-client, cli
- ยกการตั้งค่า TypeScript 6, Biome, Vitest, tsup, `.githooks` และ CI แยกไฟล์ต่อ OS มาจาก Probevia
- license MIT เหมือน Probevia
- `apps/desktop` เป็นหน้าเว็บเปล่าที่ build ได้ ส่วน Tauri มาพร้อมงานโครงแอป

## ผลที่ตามมา

- `pnpm build` ไม่ต้องมี Rust
- ทุก package ตั้ง `private: true` จนกว่าจะถึงงาน publish ลง npm
