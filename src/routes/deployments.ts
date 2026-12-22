import { Router } from "express";
import { listenDeployment, listenDeployments } from "../controllers/deployments";

const router = Router({ mergeParams: true });

router.get("/realtime", listenDeployments);
router.get("/:deploymentId/realtime", listenDeployment);

export const deploymentsRouter = router;
