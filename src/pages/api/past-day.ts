import { gzip } from "node:zlib";
import { promisify } from "node:util";
import type { NextApiRequest, NextApiResponse } from "next";
import { getPastDay } from "@/lib/server/replayArchive";

const compress = promisify(gzip);

export const config = { maxDuration: 60 };

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const day = await getPastDay();
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
    res.setHeader("Vary", "Accept-Encoding");
    if (/\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Encoding", "gzip");
      return res.status(200).send(await compress(JSON.stringify(day)));
    }
    return res.status(200).json(day);
  } catch (error) {
    console.error("Past-day archive:", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({
      error:
        "Yesterday’s archive is not available right now. Try again shortly.",
    });
  }
}
