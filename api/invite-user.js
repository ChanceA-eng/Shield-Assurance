import { accountEmailHandler } from "../lib/account-email.js";
import { crmSsoHandler } from "../lib/crm-sso.js";

const invite = accountEmailHandler();
const recovery = accountEmailHandler({ recoveryOnly: true });
const crmSso = crmSsoHandler();

export default function handler(req, res) {
    if (req.query?.flow === "crm-sso") return crmSso(req, res);
    return (req.query?.flow === "recovery" ? recovery : invite)(req, res);
}
