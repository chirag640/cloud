import request from "supertest";
import { z } from "zod";

export const adminPassword = "Correct-Horse-42!";

export type TestAgent = ReturnType<typeof request.agent>;

const csrfResponseSchema = z.object({
  data: z.object({
    csrfToken: z.string(),
  }),
});

const setupResponseSchema = z.object({
  data: z.object({
    user: z.object({
      id: z.string(),
      username: z.string(),
      requireNewDeviceApproval: z.boolean(),
    }),
    session: z.object({
      id: z.string(),
      approvalStatus: z.string(),
    }),
    recoveryCodes: z.array(z.string()),
  }),
});

const loginResponseSchema = z.object({
  data: z.object({
    user: z.object({
      id: z.string(),
      username: z.string(),
    }),
    session: z.object({
      id: z.string(),
      approvalStatus: z.string(),
    }),
  }),
});

export async function getCsrfToken(agent: TestAgent): Promise<string> {
  const response = await agent.get("/api/v1/auth/csrf").expect(200);
  return csrfResponseSchema.parse(response.body as unknown).data.csrfToken;
}

export async function setupAdmin(
  agent: TestAgent,
  csrfToken: string,
  options: {
    generateRecoveryCodes?: boolean;
    requireNewDeviceApproval?: boolean;
  } = {},
): Promise<z.infer<typeof setupResponseSchema>["data"]> {
  const response = await agent
    .post("/api/v1/auth/setup")
    .set("x-csrf-token", csrfToken)
    .send({
      username: "admin",
      password: adminPassword,
      generateRecoveryCodes: options.generateRecoveryCodes ?? false,
      requireNewDeviceApproval: options.requireNewDeviceApproval ?? false,
    })
    .expect(201);

  return setupResponseSchema.parse(response.body as unknown).data;
}

export async function login(
  agent: TestAgent,
  csrfToken: string,
  password = adminPassword,
): Promise<z.infer<typeof loginResponseSchema>["data"]> {
  const response = await agent
    .post("/api/v1/auth/login")
    .set("x-csrf-token", csrfToken)
    .send({ username: "admin", password })
    .expect(200);

  return loginResponseSchema.parse(response.body as unknown).data;
}
