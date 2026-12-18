import type { LoaderFunctionArgs } from "@remix-run/node";
import { startWorkspaceLogin } from "../team/auth.server";
export const loader = ({ request }: LoaderFunctionArgs) =>
  startWorkspaceLogin(request);
