import { Router, type IRouter } from "express";
import healthRouter from "./health";
import predictionRouter from "./prediction";
import robotRouter from "./robot";
import missionRouter from "./mission";

const router: IRouter = Router();

router.use(healthRouter);
router.use(predictionRouter);
router.use(robotRouter);
router.use(missionRouter);

export default router;
