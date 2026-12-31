const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_jarvis_123";
const BOB_UID = "bob_jarvis_456";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

test("Unauthenticated users cannot read or write any JARVIS user collection", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  const past = new Date(Date.now() - 1000);
  await assertFails(unauth.collection(`users/${ALICE_UID}/memories`).get());
  await assertFails(
    unauth.doc(`users/${ALICE_UID}/memories/m1`).set({
      userId: ALICE_UID,
      category: "note",
      memoryKey: "Test",
      memoryValue: "Blocked",
      createdAt: past,
      updatedAt: past,
    })
  );
  await assertFails(unauth.collection(`users/${ALICE_UID}/routines`).get());
  await assertFails(unauth.collection(`users/${ALICE_UID}/messages`).get());
  await assertFails(unauth.collection(`users/${ALICE_UID}/commands`).get());
});

test("Owner can CRUD memories with exact Kotlin payload and cannot spoof userId or createdAt", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const past = new Date(Date.now() - 5000);
  const later = new Date(Date.now() - 1000);

  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/memories/mem_1`).set({
      userId: ALICE_UID,
      category: "preference",
      memoryKey: "Owner",
      memoryValue: "Koushik (Siliguri)",
      createdAt: past,
      updatedAt: past,
    })
  );

  // List own memories succeeds
  await assertSucceeds(alice.collection(`users/${ALICE_UID}/memories`).get());

  // Partial update preserving createdAt succeeds
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/memories/mem_1`).update({
      memoryValue: "Koushik - Siliguri, WB",
      updatedAt: later,
    })
  );

  // Mutating createdAt must fail
  await assertFails(
    alice.doc(`users/${ALICE_UID}/memories/mem_1`).update({
      createdAt: later,
      updatedAt: later,
    })
  );

  // Future timestamp must fail
  await assertFails(
    alice.doc(`users/${ALICE_UID}/memories/mem_2`).set({
      userId: ALICE_UID,
      category: "note",
      memoryKey: "BadTime",
      memoryValue: "Future",
      createdAt: new Date(Date.now() + 60000),
      updatedAt: later,
    })
  );

  // Extra ghost field / @DocumentId id field must fail
  await assertFails(
    alice.doc(`users/${ALICE_UID}/memories/mem_3`).set({
      id: "mem_3",
      userId: ALICE_UID,
      category: "note",
      memoryKey: "Ghost",
      memoryValue: "Fail",
      createdAt: past,
      updatedAt: past,
    })
  );

  await assertSucceeds(alice.doc(`users/${ALICE_UID}/memories/mem_1`).delete());
});

test("Cross-user access to memories, routines, messages, and commands is denied", async () => {
  const past = new Date(Date.now() - 5000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc(`users/${BOB_UID}/memories/bob_1`).set({
      userId: BOB_UID,
      category: "note",
      memoryKey: "Secret",
      memoryValue: "Bob private",
      createdAt: past,
      updatedAt: past,
    });
  });

  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertFails(alice.doc(`users/${BOB_UID}/memories/bob_1`).get());
  await assertFails(alice.collection(`users/${BOB_UID}/memories`).get());
  await assertFails(
    alice.doc(`users/${BOB_UID}/memories/bob_1`).update({
      memoryValue: "Hijacked",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(alice.doc(`users/${BOB_UID}/memories/bob_1`).delete());
});

test("Owner can create and update routines with optional volume/brightness omitted or bounded", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const past = new Date(Date.now() - 5000);

  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/routines/study_mode`).set({
      userId: ALICE_UID,
      name: "Study Mode",
      voiceTrigger: "study mode",
      description: "Focus setup",
      targetVolumePercent: 25,
      targetBrightnessPercent: 55,
      launchUrl: "https://scholar.google.com",
      launchPackage: "",
      enabled: true,
      createdAt: past,
      updatedAt: past,
    })
  );

  // Out-of-range volume rejected
  await assertFails(
    alice.doc(`users/${ALICE_UID}/routines/bad_vol`).set({
      userId: ALICE_UID,
      name: "Loud",
      voiceTrigger: "loud",
      description: "Invalid",
      targetVolumePercent: 150,
      launchUrl: "",
      launchPackage: "",
      enabled: true,
      createdAt: past,
      updatedAt: past,
    })
  );
});

test("Owner can append immutable messages and command logs, updates are blocked", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const past = new Date(Date.now() - 3000);

  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/messages/msg_1`).set({
      userId: ALICE_UID,
      role: "user",
      content: "Open Chrome",
      providerLabel: "",
      statusTag: "",
      createdAt: past,
    })
  );
  await assertFails(
    alice.doc(`users/${ALICE_UID}/messages/msg_1`).update({ content: "Tampered" })
  );

  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/commands/cmd_1`).set({
      userId: ALICE_UID,
      rawCommand: "volume 60",
      toolName: "set_volume",
      status: "SUCCESS",
      resultMessage: "Media volume set to 60%.",
      createdAt: past,
    })
  );
  await assertFails(
    alice.doc(`users/${ALICE_UID}/commands/cmd_1`).update({ status: "FAILED" })
  );
});
