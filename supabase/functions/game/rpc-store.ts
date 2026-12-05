import type {
  CloudRoom,
  CloudStore,
  CommitInput,
  CommitResult,
  SavedRequest,
} from "../../../packages/cloud/src/types.ts";

export interface RpcErrorLike {
  code?: string;
  message?: string;
}

export interface RpcResult {
  data: unknown;
  error: RpcErrorLike | null;
}

/** The small part of SupabaseClient used by the Edge Function. */
export interface RpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<RpcResult>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rpcFailure(name: string, error: RpcErrorLike): Error {
  const code = typeof error.code === "string" ? ` (${error.code})` : "";
  return new Error(`RPC ${name} gagal${code}`);
}

function requireCommitResult(value: unknown): CommitResult {
  if (!isObject(value) || typeof value.status !== "string") {
    throw new Error("RPC wni_commit_room mengembalikan hasil tidak valid");
  }

  switch (value.status) {
    case "committed":
    case "conflict":
    case "seat_conflict":
    case "request_mismatch":
      return { status: value.status };
    case "duplicate":
      if (!isObject(value.response) || typeof value.fingerprint !== "string") {
        throw new Error(
          "RPC wni_commit_room mengembalikan duplikat tidak valid",
        );
      }
      return value as unknown as CommitResult;
    default:
      throw new Error("RPC wni_commit_room mengembalikan status tidak dikenal");
  }
}

export class SupabaseRpcStore implements CloudStore {
  constructor(private readonly client: RpcClient) {}

  private async call(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw rpcFailure(name, error);
    return data;
  }

  async findRoom(userId: string): Promise<string | null> {
    const value = await this.call("wni_find_room", { p_user_id: userId });
    if (value === null) return null;
    if (typeof value !== "string") {
      throw new Error("RPC wni_find_room mengembalikan hasil tidak valid");
    }
    return value;
  }

  async loadRoom(code: string): Promise<CloudRoom | null> {
    const value = await this.call("wni_load_room", { p_code: code });
    if (value === null) return null;
    if (!isObject(value)) {
      throw new Error("RPC wni_load_room mengembalikan hasil tidak valid");
    }
    return value as unknown as CloudRoom;
  }

  async readRequest(
    userId: string,
    requestId: string,
  ): Promise<SavedRequest | null> {
    const value = await this.call("wni_read_request", {
      p_user_id: userId,
      p_request_id: requestId,
    });
    if (value === null) return null;
    if (
      !isObject(value) || typeof value.fingerprint !== "string" ||
      !isObject(value.response)
    ) {
      throw new Error("RPC wni_read_request mengembalikan hasil tidak valid");
    }
    return value as unknown as SavedRequest;
  }

  async commit(input: CommitInput): Promise<CommitResult> {
    const value = await this.call("wni_commit_room", {
      p_actor: input.actor,
      p_request_id: input.requestId,
      p_fingerprint: input.fingerprint,
      p_expected_revision: input.expectedRevision,
      p_record: input.record,
      p_views: input.views,
      p_response: input.response,
    });
    return requireCommitResult(value);
  }

  async rateLimit(userId: string): Promise<boolean> {
    const value = await this.call("wni_rate_limit", { p_user_id: userId });
    if (typeof value !== "boolean") {
      throw new Error("RPC wni_rate_limit mengembalikan hasil tidak valid");
    }
    return value;
  }
}
