import "dotenv/config";
import "express-async-errors";
import express from "express";
import cors from "cors";
import { ussdRouter } from "./routes/ussd";
import { serviceRouter } from "./routes/services";
import { apiRouter } from "./routes/api";
import { authRouter } from "./routes/auth";

const app = express();
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:3000,http://localhost:3001,http://localhost:8081,http://localhost:8082,http://127.0.0.1:3000,http://127.0.0.1:3001,http://127.0.0.1:8081,http://127.0.0.1:8082")
  .split(",").map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) callback(null, true);
    else callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  }
}));
app.use(express.json());
app.use("/api/telecom/ussd", ussdRouter);
app.use("/api/auth", authRouter);
app.use("/api/services", serviceRouter);
app.use("/api", apiRouter);

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: "Internal server error." });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Circular Agri-Market API listening on ${port}`));
