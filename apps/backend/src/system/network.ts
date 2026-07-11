import os from "node:os";

export interface SafeNetworkAddress {
  interfaceName: string;
  address: string;
  family: "IPv4";
  internal: boolean;
}

export function getSafeNetworkInfo(port: number): {
  hostname: string;
  port: number;
  addresses: SafeNetworkAddress[];
} {
  const interfaces = os.networkInterfaces();
  const addresses: SafeNetworkAddress[] = [];

  for (const [interfaceName, records] of Object.entries(interfaces)) {
    for (const record of records ?? []) {
      if (record.family === "IPv4" && !record.internal) {
        addresses.push({
          interfaceName,
          address: record.address,
          family: "IPv4",
          internal: record.internal,
        });
      }
    }
  }

  return {
    hostname: os.hostname(),
    port,
    addresses,
  };
}
