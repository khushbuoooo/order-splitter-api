declare global {
  namespace Express {
    interface Locals {
      requestId?: string;
      partnerId?: string;
    }
  }
}

export {};
