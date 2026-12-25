const COMPANY_DOMAIN = "halagames.com";

const isCompanyHost = (host: string) => {
  const name = host.toLowerCase();
  return name === COMPANY_DOMAIN || name.endsWith(`.${COMPANY_DOMAIN}`);
};

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[digits.length - 1 - index]);
    const doubled = index % 2 === 1 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

type Kind = "email" | "phone" | "citizen_id" | "card";

/** BR-08, as the Library has them (`checks/personal-data.ts`), which checks again. */
export const PERSONAL_DATA: [kind: Kind, pattern: RegExp, isPersonal?: (match: RegExpExecArray) => boolean][] = [
  [
    "email",
    /[\w.%+-]@((?:[a-z0-9-]+\.)+[a-z]{2,})/gi,
    // `logo@2x.png` is a file name.
    ([, domain = ""]) => !isCompanyHost(domain) && !/^\dx\.(?:png|jpe?g|webp|gif|svg)$/i.test(domain),
  ],
  // Mobile, then landline.
  [
    "phone",
    /(?<![\w+]|\d\.)(?:(?:\+|00)84[ .-]?[35789](?:[ .-]?\d){8}|84[35789]\d{8}|0[35789]\d(?:[ .-]?\d){7}|(?:\+84[ .-]?|0)2\d(?:[ .()-]{0,2}\d){8})(?!\w)/g,
  ],
  // Not the last group of a UUID, which has 12 digits too.
  ["citizen_id", /(?<!\w|\d\.|[\da-f]{8}-(?:[\da-f]{4}-){3})0\d{2}(?:[ .-]?\d{3}){3}(?!\w)/gi],
  [
    "card",
    /(?<!\w|\d\.)(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{1,4}(?:\1\d{1,3})?|\d{4}[ -]\d{6}[ -]\d{4,5})(?!\w)/g,
    ([digits]) => passesLuhn(digits.replace(/\D/g, "")),
  ],
];
