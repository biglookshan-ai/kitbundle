import type { LoaderFunctionArgs } from "@remix-run/node";
import { finishWorkspaceLogin } from "../team/auth.server";
export const loader = ({ request }: LoaderFunctionArgs) =>
  finishWorkspaceLogin(request);
