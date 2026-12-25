import { createHash } from "crypto";
import { eq } from "drizzle-orm";
import { FastifyReply, FastifyRequest } from "fastify";
import { db } from "../../db/postgres/postgres.js";
import { sites } from "../../db/postgres/schema.js";

interface SiteIdParams {
  Params: {
    siteId: string;
  };
}

const MAX_ICON_SIZE = 50 * 1024; // 50KB
// Base64 length of MAX_ICON_SIZE bytes; anything longer cannot fit the limit.
const MAX_ICON_BASE64_LENGTH = Math.ceil(MAX_ICON_SIZE / 3) * 4;

export async function getSiteIcon(
  request: FastifyRequest<SiteIdParams>,
  reply: FastifyReply
) {
  const parsedSiteId = Number.parseInt(request.params.siteId, 10);
  if (!Number.isInteger(parsedSiteId) || parsedSiteId <= 0) {
    return reply.status(400).send({ error: "Invalid site ID" });
  }

  try {
    const site = await db.query.sites.findFirst({
      where: eq(sites.siteId, parsedSiteId),
      columns: { icon: true },
    });

    if (!site?.icon) {
      return reply.status(404).send({ error: "No icon found" });
    }

    const icon = Buffer.from(site.icon);
    // The URL is fixed, so without revalidation a re-uploaded icon would stay
    // stale in every sidebar and site card until the cache expired.
    const etag = `"${createHash("sha1").update(icon).digest("hex")}"`;

    if (request.headers["if-none-match"] === etag) {
      return reply.header("ETag", etag).header("Cache-Control", "public, max-age=0, must-revalidate").status(304).send();
    }

    return reply
      .header("Content-Type", "image/png")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'; sandbox")
      .header("ETag", etag)
      .header("Cache-Control", "public, max-age=0, must-revalidate")
      .send(icon);
  } catch (error) {
    console.error("Error retrieving site icon:", error);
    return reply.status(500).send({ error: "Internal server error" });
  }
}

export async function uploadSiteIcon(
  request: FastifyRequest<SiteIdParams & { Body: { icon: string } }>,
  reply: FastifyReply
) {
  const parsedSiteId = Number.parseInt(request.params.siteId, 10);
  if (!Number.isInteger(parsedSiteId) || parsedSiteId <= 0) {
    return reply.status(400).send({ error: "Invalid site ID" });
  }

  if (!request.body) {
    return reply.status(400).send({ error: "Request body is required" });
  }

  const { icon } = request.body as { icon?: unknown };

  if (!icon) {
    return reply.status(400).send({ error: "icon field is required" });
  }

  // Checked before decoding: Buffer.from() would otherwise allocate whatever
  // size an array-like or oversized value asks for.
  if (typeof icon !== "string") {
    return reply.status(400).send({ error: "icon must be a base64 string" });
  }

  if (icon.length > MAX_ICON_BASE64_LENGTH) {
    return reply.status(400).send({ error: "Icon exceeds 50KB limit" });
  }

  try {
    const buffer = Buffer.from(icon, "base64");

    if (buffer.length > MAX_ICON_SIZE) {
      return reply.status(400).send({ error: "Icon exceeds 50KB limit" });
    }

    // Validate PNG magic bytes
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(pngMagic)) {
      return reply.status(400).send({ error: "Icon must be a PNG image" });
    }

    const result = await db
      .update(sites)
      .set({ icon: buffer })
      .where(eq(sites.siteId, parsedSiteId))
      .returning({ siteId: sites.siteId });

    if (result.length === 0) {
      return reply.status(404).send({ error: "Site not found" });
    }

    return reply.status(200).send({ success: true });
  } catch (error) {
    console.error("Error uploading site icon:", error);
    return reply.status(500).send({ error: "Internal server error" });
  }
}

export async function deleteSiteIcon(
  request: FastifyRequest<SiteIdParams>,
  reply: FastifyReply
) {
  const parsedSiteId = Number.parseInt(request.params.siteId, 10);
  if (!Number.isInteger(parsedSiteId) || parsedSiteId <= 0) {
    return reply.status(400).send({ error: "Invalid site ID" });
  }

  try {
    const result = await db
      .update(sites)
      .set({ icon: null })
      .where(eq(sites.siteId, parsedSiteId))
      .returning({ siteId: sites.siteId });

    if (result.length === 0) {
      return reply.status(404).send({ error: "Site not found" });
    }

    return reply.status(200).send({ success: true });
  } catch (error) {
    console.error("Error deleting site icon:", error);
    return reply.status(500).send({ error: "Internal server error" });
  }
}
