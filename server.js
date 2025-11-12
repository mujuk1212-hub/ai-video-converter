// server.js — YouTube MP4/MP3 추출 + 간단 Anime(만화) 변환 백엔드
import express from "express";
import cors from "cors";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const tmp = (...p) => path.join(os.tmpdir(), ...p);
const run = (cmd, args, opts = {}) =>
  new Promise((resolve, reject) => {
    const ps = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let err = "";
    ps.stderr.on("data", (d) => (err += d.toString()));
    ps.on("close", (code) => (code === 0 ? resolve(0) : reject(new Error(err))));
  });

async function ytdlp(url, out, fmt = "bestvideo*+bestaudio/best") {
  await run("yt-dlp", ["-f", fmt, "-o", out, "--merge-output-format", "mp4", "--no-progress", "--quiet", url]);
}

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.post("/api/extract_mp4", async (req, res) => {
  try {
    const url = req.body?.url;
    if (!url) return res.status(400).json({ error: "URL 누락" });
    const out = tmp(`ytdlp_${Date.now()}.mp4`);
    await ytdlp(url, out);
    res.setHeader("Content-Type", "video/mp4");
    fs.createReadStream(out)
      .on("close", () => fs.rm(out, { force: true }, () => {}))
      .pipe(res);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/extract_mp3", async (req, res) => {
  try {
    const url = req.body?.url;
    if (!url) return res.status(400).json({ error: "URL 누락" });
    const v = tmp(`in_${Date.now()}.mp4`);
    const a = tmp(`out_${Date.now()}.mp3`);
    await ytdlp(url, v, "bestaudio/best");
    await run("ffmpeg", ["-y", "-i", v, "-vn", "-acodec", "libmp3lame", a, "-loglevel", "error"]);
    res.setHeader("Content-Type", "audio/mpeg");
    fs.createReadStream(a)
      .on("close", () => {
        fs.rm(v, { force: true }, () => {});
        fs.rm(a, { force: true }, () => {});
      })
      .pipe(res);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/convert_anime", async (req, res) => {
  try {
    const url = req.body?.url;
    if (!url) return res.status(400).json({ error: "URL 누락" });
    const vIn = tmp(`src_${Date.now()}.mp4`);
    const vOut = tmp(`anime_${Date.now()}.mp4`);
    await ytdlp(url, vIn);
    const vf =
      "format=yuv420p,hqdn3d,bilateral=sigmaS=3:sigmaR=0.05," +
      "edgedetect=low=0.05:high=0.15:planes=7,negate,boxblur=1,negate,unsharp=lx=7:ly=7:la=1.5";
    await run("ffmpeg", ["-y", "-i", vIn, "-vf", vf, "-preset", "veryfast", "-c:v", "libx264", "-c:a", "aac", "-b:a", "128k", vOut, "-loglevel", "error"]);
    res.setHeader("Content-Type", "video/mp4");
    fs.createReadStream(vOut)
      .on("close", () => {
        fs.rm(vIn, { force: true }, () => {});
        fs.rm(vOut, { force: true }, () => {});
      })
      .pipe(res);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log("✅ 서버 가동 중 → 포트:", PORT));
