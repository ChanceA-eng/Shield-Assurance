import { accountEmailHandler } from "../lib/account-email.js";

const invite = accountEmailHandler();
const recovery = accountEmailHandler({ recoveryOnly: true });

export default function handler(req, res) {
    return (req.query?.flow === "recovery" ? recovery : invite)(req, res);
}
