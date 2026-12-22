import { App } from "../../../prisma/generated/client";

import { randomUUID } from "node:crypto";
import { Response } from "express";

type SessionId = string;
type AppId = string;

const deploymentSubscribers = new Map<AppId, Map<SessionId, Response>>();

export function addDeploymentSubscriber(subscriber: Response, app: App) {
  const deploymentApp =
    deploymentSubscribers.get(app.id) ??
    deploymentSubscribers.set(app.id, new Map()).get(app.id);

  const id = randomUUID();

  deploymentApp?.set(id, subscriber);

  return id;
}

export function removeDeploymentSubscriber(id: string, app: App) {
  deploymentSubscribers.get(app.id)?.delete(id);
}

export const sendDeploymentEvent = (appId: string, log?: string) => {
  const subscribers = [...(deploymentSubscribers.get(appId)?.values() ?? [])];

  for (const subscriber of subscribers) {
    subscriber.write(`data: ${JSON.stringify(log ?? null)}\n\n`);
  }
};
