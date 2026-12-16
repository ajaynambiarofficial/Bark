import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { applicationSettings } from "../db/schema.js";

export const publicRouter = Router();

publicRouter.get("/login-settings", async (_request, response) => {
  const [[snowSetting], [haloSetting]] = await Promise.all([
    db.select({ value: applicationSettings.value }).from(applicationSettings).where(eq(applicationSettings.key, "login.snow.enabled")).limit(1),
    db.select({ value: applicationSettings.value }).from(applicationSettings).where(eq(applicationSettings.key, "home.halo.enabled")).limit(1),
  ]);
  response.json({ data: { snowEnabled: snowSetting?.value !== false, homeHaloEnabled: haloSetting?.value !== false } });
});

publicRouter.get("/guide-faqs", async (_request, response) => {
  const [setting] = await db.select({ value: applicationSettings.value }).from(applicationSettings).where(eq(applicationSettings.key, "guide.faqs")).limit(1);
  const value: unknown = setting?.value;
  const faqs = Array.isArray(value) ? value.filter((item): item is { id: string; category: string; question: string; answer: string; active: boolean } =>
    Boolean(item) && typeof item.id === "string" && typeof item.category === "string" && typeof item.question === "string" && typeof item.answer === "string" && typeof item.active === "boolean" && item.active
  ) : null;
  response.json({ data: faqs });
});
