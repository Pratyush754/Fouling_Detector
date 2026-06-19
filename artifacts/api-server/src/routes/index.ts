import { Router, type IRouter } from "express";
import healthRouter from "./health";
import predictionRouter from "./prediction";
import robotRouter from "./robot";

const router: IRouter = Router();

router.use(healthRouter);
router.use(predictionRouter);
router.use(robotRouter);

export default router;
