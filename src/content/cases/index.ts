// Every case is imported here so it is bundled with the server.
// This module is server-only: case JSON holds the answers.
import "server-only";
import type { CaseData } from "@/lib/types";
import case0001 from "./case-0001.json";

export const ALL_CASES = [case0001] as CaseData[];
