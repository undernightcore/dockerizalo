import { Response } from "express";
import { EventEmitter } from "node:events";

const events = new EventEmitter();
events.setMaxListeners(0);

export const sendDeploymentsEvent = (appId: string) =>
  events.emit(`app:${appId}`);

export const sendDeploymentDetailEvent = (id: string) =>
  events.emit(`deployment:${id}`);

export const subscribeToDeployments = async (
  res: Response,
  channel: string,
  load: () => Promise<unknown>
) => {
  // Serialize snapshots so an earlier query can't overwrite a newer result.
  let loading = false;
  let pending = false;
  const refresh = async () => {
    pending = true;
    if (loading) return;
    loading = true;
    while (pending && !res.destroyed) {
      pending = false;
      const snapshot = await load();
      if (res.destroyed) return;
      if (!res.headersSent) {
        if (!snapshot) {
          res.status(404).json({ message: "There is no deployment with that id" });
          return;
        }
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Connection", "keep-alive");
      }
      res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
    }
    loading = false;
  };

  const listener = () => refresh().catch(() => res.end());
  events.on(channel, listener);
  res.on("close", () => events.off(channel, listener));
  await refresh();
};
