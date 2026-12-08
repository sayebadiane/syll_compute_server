import type { FastifyInstance, FastifyReply } from "fastify";
import { IMAGE_WIDTHS, type ImageService, type ImageWidth } from "./service.js";

const FILE_PATTERN = /^(\d+)\.webp$/;

function parseId(value: string): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parseWidth(file: string): ImageWidth | null {
  const width = Number(FILE_PATTERN.exec(file)?.[1]);
  return IMAGE_WIDTHS.includes(width as ImageWidth) ? (width as ImageWidth) : null;
}

function notFound(reply: FastifyReply) {
  reply.header("Cache-Control", "public, max-age=300");
  return reply.code(404).send({ error: "Image introuvable" });
}

export async function imageRoutes(app: FastifyInstance, { images }: { images: ImageService }) {
  /** GET /img/:id/:width.webp?v=<version> : image principale. */
  app.get<{ Params: { id: string; file: string }; Querystring: { v?: string } }>("/:id/:file", async (request, reply) => {
    const id = parseId(request.params.id);
    const width = parseWidth(request.params.file);
    const image = id && width ? await images.getImage(id, width) : null;
    if (!image) return notFound(reply);

    // Avec ?v= (version du produit), l'URL change quand la photo change : cache long sans risque.
    reply.header("Cache-Control", request.query.v ? "public, max-age=31536000, immutable" : "public, max-age=3600");
    return reply.type("image/webp").send(image);
  });

  /** GET /img/:id/gallery/:attachmentId/:width.webp : photo supplémentaire. */
  app.get<{ Params: { id: string; attachmentId: string; file: string } }>(
    "/:id/gallery/:attachmentId/:file",
    async (request, reply) => {
      const id = parseId(request.params.id);
      const attachmentId = parseId(request.params.attachmentId);
      const width = parseWidth(request.params.file);
      const image = id && attachmentId && width ? await images.getGalleryImage(id, attachmentId, width) : null;
      if (!image) return notFound(reply);

      reply.header("Cache-Control", "public, max-age=31536000, immutable");
      return reply.type("image/webp").send(image);
    },
  );
}
