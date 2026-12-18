import type { ActionFunctionArgs } from "@remix-run/node";
import { signOutWorkspace } from "../team/auth.server";
export const action = ({ request }: ActionFunctionArgs) =>
  signOutWorkspace(request);
