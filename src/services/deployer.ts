import {
  App,
  BindMount,
  Deployment,
  EnvironmentVariable,
  Label,
  Network,
  PortMapping,
} from "../../prisma/generated/client";
import { createComposeConfiguration } from "../helpers/docker";
import {
  saveComposeConfiguration,
  startComposeStack,
  stopComposeStack,
} from "./docker";
import { getOrCreateAppDirectory } from "./fs";
import { prisma } from "./prisma";
import { sendAppEvent } from "./realtime/app";
import { sendDeploymentEvent } from "./realtime/deploy";
import {
  sendDeploymentDetailEvent,
  sendDeploymentsEvent,
} from "./realtime/deployments";

const currentDeployments = new Map<string, Set<{ log: string }>>();

export const initDeploy = async (
  app: App,
  source: Pick<Deployment, "image" | "manual"> & { buildId?: string },
  ports: PortMapping[],
  volumes: BindMount[],
  variables: EnvironmentVariable[],
  networks: Network[],
  labels: Label[]
) => {
  const active = currentDeployments.get(app.id) ?? new Set<{ log: string }>();
  const current = { log: "[INFO] Deployment has started!\n" };
  active.add(current);
  currentDeployments.set(app.id, active);
  sendDeploymentEvent(app.id, current.log);

  try {
    const { id } = await prisma.deployment.create({
      data: { appId: app.id, ...source, log: current.log },
    });
    sendDeploymentsEvent(app.id);

    // Keep at most one log write in flight, combining chunks that arrive during it.
    let writing = Promise.resolve();
    const append = (message: string) => {
      current.log += message;
      sendDeploymentEvent(app.id, getDeploymentLogs(app.id));
      const length = current.log.length;
      writing = writing
        .then(async () => {
          if (length !== current.log.length) return;
          await prisma.deployment.update({
            where: { id },
            data: { log: current.log },
          });
          sendDeploymentDetailEvent(id);
        })
        .catch(() => console.warn("[WARN] Could not save deployment progress"));
    };

    let success = false;
    try {
      const path = await getOrCreateAppDirectory(app);
      await stopComposeStack(path);
      await sendAppEvent(app.id);

      const composeFile = createComposeConfiguration(
        app,
        source.image,
        ports,
        volumes,
        variables,
        networks,
        labels
      );
      await saveComposeConfiguration(composeFile, path);

      append("[INFO] Starting compose stack...\n\n");
      await startComposeStack(path, append);
      current.log += "\n[INFO] Deployment finished successfully!\n";
      success = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      current.log += `\n[ERROR] Deployment failed: ${message}\n`;
      throw error;
    } finally {
      await writing;
      await prisma.deployment.update({
        where: { id },
        data: {
          log: current.log,
          status: success ? "SUCCESS" : "FAILED",
          finishedAt: new Date(),
        },
      });
      sendDeploymentDetailEvent(id);
      sendDeploymentsEvent(app.id);
    }
  } finally {
    active.delete(current);
    if (!active.size) currentDeployments.delete(app.id);
    sendDeploymentEvent(app.id, getDeploymentLogs(app.id));
    await sendAppEvent(app.id);
  }
};

export const getDeploymentLogs = (appId: string) =>
  [...(currentDeployments.get(appId) ?? [])].at(-1)?.log;

export const isDeploying = (appId: string) => currentDeployments.has(appId);
