import { RequestHandler } from "express";
import { authenticateMember } from "../services/auth";
import { prisma } from "../services/prisma";
import { subscribeToDeployments } from "../services/realtime/deployments";

export const listenDeployments: RequestHandler = async (req, res) => {
  const { app } = await authenticateMember(req);
  if (!app) return res.status(404).json({ message: "This app does not exist" });

  await subscribeToDeployments(res, `app:${app.id}`, () =>
    prisma.deployment.findMany({
      where: { appId: app.id },
      select: {
        id: true,
        buildId: true,
        image: true,
        manual: true,
        status: true,
        createdAt: true,
        finishedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
};

export const listenDeployment: RequestHandler<{
  appId: string;
  deploymentId: string;
}> = async (req, res) => {
  const { app } = await authenticateMember(req);
  if (!app) return res.status(404).json({ message: "This app does not exist" });

  const id = req.params.deploymentId;
  await subscribeToDeployments(res, `deployment:${id}`, () =>
    prisma.deployment.findUnique({ where: { id, appId: app.id } })
  );
};
