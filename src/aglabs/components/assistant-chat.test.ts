import { describe, expect, it } from "vitest";
import { tidyDraft } from "./assistant-chat";

describe("tidyDraft", () => {
  it("hides the asterisks of a bold not closed yet", () => {
    expect(tidyDraft("6. **Of")).toBe("6. Of");
    expect(tidyDraft("**Ok** e **mai")).toBe("**Ok** e mai");
  });

  it("keeps complete text as it is", () => {
    expect(tidyDraft("**Ok** pronto")).toBe("**Ok** pronto");
    expect(tidyDraft("sem negrito")).toBe("sem negrito");
  });
});
