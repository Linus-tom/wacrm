// AG LABS: the company fields as every screen asks them (onboarding and
// Tom → Sobre a empresa): same labels, examples and limits.

/** Same limit as PATCH /api/account (upstream MAX_NAME_LEN). */
export const COMPANY_NAME_MAX = 80;
/** aglabs_assistant.business_summary (migration 9003). */
export const ABOUT_MAX = 1000;

export const COMPANY_NAME_LABEL = "Nome da empresa";
/** A solo professional uses the name the clients know, often their own. */
export const COMPANY_NAME_PLACEHOLDER = "Ex.: Barbearia do Zé ou Dra. Ana Souza";
export const ABOUT_LABEL = "O que a empresa faz";
export const ABOUT_PLACEHOLDER = "Ex.: barbearia em Rio Verde, corte e barba com hora marcada.";
