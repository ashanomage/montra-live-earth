// Cloudflare Pages Function: /api/* goes to the same handler the Worker uses.
// Static files are served by Pages directly, so the globe textures stay on the fast asset path.
import worker from "../../worker/index.js";

export const onRequest = ({ request, env }) => worker.fetch(request, env);
