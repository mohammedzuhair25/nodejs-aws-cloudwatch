import express from "express";
import cors from "cors";
import { CloudWatchClient, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.static(path.join(__dirname, "public")));

const cloudwatch = new CloudWatchClient({
  region: process.env.AWS_REGION || "me-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY,
    secretAccessKey: process.env.AWS_SECRET_KEY
  }
});

// Generic function to fetch RDS metric
async function getRdsMetric(metricName, statistic = "Average") {
  const params = {
    Namespace: "AWS/RDS",
    MetricName: metricName,
    Dimensions: [{ Name: "DBInstanceIdentifier", Value: process.env.RDS_INSTANCE_ID }],
    StartTime: new Date(Date.now() - 3600 * 1000), // last 1 hour
    EndTime: new Date(),
    Period: 300, // 5 min
    Statistics: [statistic]
  };
  return cloudwatch.send(new GetMetricStatisticsCommand(params));
}

// CPU
app.get("/rds/cpu", async (req, res) => {
  try { const data = await getRdsMetric("CPUUtilization", "Average"); res.json(data); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// Free Storage
app.get("/rds/storage", async (req, res) => {
  try { const data = await getRdsMetric("FreeStorageSpace", "Minimum"); res.json(data); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// Database Connections
app.get("/rds/connections", async (req, res) => {
  try { const data = await getRdsMetric("DatabaseConnections", "Average"); res.json(data); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// BinLog Disk Usage
app.get("/rds/binlog", async (req, res) => {
  try { const data = await getRdsMetric("BinLogDiskUsage", "Maximum"); res.json(data); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// Freeable Memory
app.get("/rds/freememory", async (req, res) => {
  try { const data = await getRdsMetric("FreeableMemory", "Minimum"); res.json(data); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// Total IOPS (ReadIOPS + WriteIOPS)
app.get("/rds/totaliops", async (req, res) => {
  try {
    const readData = await getRdsMetric("ReadIOPS", "Average");
    const writeData = await getRdsMetric("WriteIOPS", "Average");

    // Match timestamps and sum
    const readPoints = readData.Datapoints || [];
    const writePoints = writeData.Datapoints || [];

    const totalPoints = readPoints.map(rp => {
      const wp = writePoints.find(w => w.Timestamp.getTime() === rp.Timestamp.getTime());
      return {
        Timestamp: rp.Timestamp,
        TotalIOPS: rp.Average + (wp ? wp.Average : 0)
      };
    });

    res.json({ Datapoints: totalPoints });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.listen(3000, () => console.log("Server running on http://localhost:3000"));
