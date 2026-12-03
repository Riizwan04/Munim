import { describe, expect, it } from "vitest";
import { languageOf } from "../src/voiceLang";
describe("the reply language follows the question, not a setting", () => {
  it.each([
    ["सुनील का कितना बाकी है", "en-IN", "hi"], ["सुनील का कितना बाकी है", "hi-IN", "hi"],
    ["Sunil ka kitna baaki hai", "en-IN", "hi"], ["Santosh ko 10 bag cement diye 390 ke hisab se", "en-IN", "hi"],
    ["how much does Sunil owe", "en-IN", "en"], ["How much Sunil has to pay", "hi-IN", "en"], ["tell me how much we owe Ajit", "hi-IN", "en"], ["aur ajit ka kitna baki hai", "en-IN", "hi"], ["open suppliers list", "hi-IN", "en"], ["Sunil kiti baki aahe", "mr-IN", "mr"],
    ["तुम्ही सुनीलचे किती बाकी आहे ते सांगा", "hi-IN", "mr"],
  ])("%s (%s) → %s", (text, code, want) => expect(languageOf(text, code.startsWith("hi") ? "hi" : code.startsWith("mr") ? "mr" : "en")).toBe(want));
});
