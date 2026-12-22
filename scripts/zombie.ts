// Mark jobs interrupted by a server restart as failed.

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../prisma/generated/client";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

const clearZombieBuilds = async () => {
  const builds = await prisma.build.findMany({ where: { status: "BUILDING" } });

  await prisma.$transaction(
    builds.map((build) =>
      prisma.build.update({
        where: { id: build.id },
        data: {
          status: "FAILED",
          finishedAt: build.updatedAt,
          log: `${build.log}\n[ERROR] Build interrupted by server restart.\n`,
        },
      })
    )
  );

  return builds.length;
};

const clearZombieDeployments = async () => {
  const deployments = await prisma.deployment.findMany({
    where: { status: "DEPLOYING" },
  });

  await prisma.$transaction(
    deployments.map((deployment) =>
      prisma.deployment.update({
        where: { id: deployment.id },
        data: {
          status: "FAILED",
          finishedAt: deployment.updatedAt,
          log: `${deployment.log}\n[ERROR] Deployment interrupted by server restart.\n`,
        },
      })
    )
  );

  return deployments.length;
};

Promise.all([clearZombieBuilds(), clearZombieDeployments()]).then(
  ([builds, deployments]) => {
    console.log(`Successfully fixed ${builds} builds and ${deployments} deployments`);
    process.exit(0);
  }
);
