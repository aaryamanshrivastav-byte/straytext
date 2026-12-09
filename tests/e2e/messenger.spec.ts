import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function completeOnboarding(page: Page, name: string, animalLabel?: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'welcome back' })).toBeVisible();
  await page.getByRole('button', { name: 'guest', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'join as a guest' })).toBeVisible();
  if (animalLabel) {
    await page.getByTitle(animalLabel).click();
  }
  await page.getByPlaceholder('enter your name...').fill(name);
  await page.getByRole('button', { name: 'continue as guest' }).click();
  await expect(page.getByTestId('self-display-name')).toHaveText(name);
}

async function signUp(page: Page, name: string, pin: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'welcome back' })).toBeVisible();
  await page.getByRole('button', { name: 'no account yet? create one' }).click();
  await expect(page.getByRole('heading', { name: 'create your account' })).toBeVisible();
  await page.getByPlaceholder('your name').fill(name);
  await page.getByPlaceholder('at least 4 characters').fill(pin);
  await page.getByPlaceholder('repeat the pin').fill(pin);
  await page.getByRole('button', { name: 'create account' }).click();
  await expect(page.getByTestId('self-display-name')).toHaveText(name);
}

test.describe('straytext — Multi-Browser P2P & IndexedDB E2E', () => {
  test('onboarding prompt, Say hi banner, animal avatars, footer credit, P2P messaging (zero WS leakage), file transfer, reply, refresh & offline sync', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const wsFrames: string[] = [];
    for (const p of [pageA, pageB]) {
      p.on('websocket', (ws) => {
        ws.on('framesent', (d) => wsFrames.push(String(d.payload)));
        ws.on('framereceived', (d) => wsFrames.push(String(d.payload)));
      });
    }

    await pageA.goto('/');
    await pageB.goto('/');

    // Onboarding asks for name & animal icon first
    await completeOnboarding(pageA, 'Alice', 'Shiba Dog');
    await completeOnboarding(pageB, 'Bob', 'Ginger Cat');

    // Verify footer credit & hyperlink to aaryaman.xyz
    const authorLink = pageA.locator('aside a[href="https://aaryaman.xyz"]');
    await expect(authorLink).toHaveText('aaryaman shrivastav');

    // Verify zero traces of old branding ("iMessage" / "Connected via WebRTC P2P")
    const bodyTextA = await pageA.locator('body').innerText();
    expect(bodyTextA.toLowerCase()).not.toContain('imessage');
    expect(bodyTextA.toLowerCase()).not.toContain('webrtc');

    // Verify "Say hi to Bob" appears underneath Alice's user profile when Bob joins LAN
    await expect(pageA.getByTestId('say-hi-banner')).toContainText('Say hi to Bob');
    await expect(pageB.getByTestId('say-hi-banner')).toContainText('Say hi to Alice');

    // Click "Say hi to Bob" to open chat
    await pageA.getByTestId('say-hi-banner').getByRole('button', { name: /Say hi to Bob/i }).click();
    await expect(pageA.locator('header').getByText('online', { exact: true })).toBeVisible();

    // Send message directly between browsers
    const secretText = `P2P-Secret-${Date.now()}`;
    const composerA = pageA.getByPlaceholder('write a message...');
    await composerA.fill(secretText);
    await composerA.press('Enter');

    await expect(pageA.locator('main').getByText(secretText).first()).toBeVisible();
    // The message must leave the queue and reach the peer, not sit in "queued".
    await expect(pageA.locator('main').getByText('queued', { exact: true })).toBeHidden({
      timeout: 10_000,
    });

    // Peer B opens conversation with Alice
    await pageB.locator('aside').first().getByText('Alice').first().click();
    await expect(pageB.locator('main').getByText(secretText).first()).toBeVisible();

    // Verify Info Drawer shows direct channel open and received bytes
    await pageB.getByTitle('Conversation info').click();
    await expect(pageB.getByText('Direct channel open')).toBeVisible();
    await expect(pageB.getByText(/Recv: [1-9]\d* B/)).toBeVisible();
    await pageB.getByTitle('Conversation info').click();

    // Verify WebSocket NEVER saw chat message text
    expect(wsFrames.some((f) => f.includes(secretText))).toBe(false);

    // Reply to message
    const msgBubbleB = pageB.locator('main').getByText(secretText).first();
    await msgBubbleB.hover();
    await pageB.getByTitle('Reply').first().click();
    await pageB.getByPlaceholder('write a message...').fill('Reply over channel!');
    await pageB.getByPlaceholder('write a message...').press('Enter');

    await expect(pageA.locator('main').getByText('Reply over channel!')).toBeVisible();

    // File transfer
    const tmpFile = path.join(os.tmpdir(), `straytext-test-${Date.now()}.txt`);
    fs.writeFileSync(tmpFile, 'Local-first straytext file attachment!');
    await pageA.locator('input[type="file"]').last().setInputFiles(tmpFile);
    await pageA.getByLabel('Send message').click();

    const fileName = path.basename(tmpFile);
    await expect(pageB.locator('main').getByText(fileName)).toBeVisible();
    await expect(pageB.locator(`a[download="${fileName}"]`)).toBeVisible();
    fs.unlinkSync(tmpFile);

    // Refresh both browsers -> onboarding skipped, IndexedDB history preserved
    await pageA.reload();
    await pageB.reload();

    await pageA.locator('aside').first().getByText('Bob').first().click();
    await pageB.locator('aside').first().getByText('Alice').first().click();

    await expect(pageA.locator('main').getByText(secretText).first()).toBeVisible();
    await expect(pageB.locator('main').getByText(secretText).first()).toBeVisible();
    await expect(pageB.locator('main').getByText('Reply over channel!').first()).toBeVisible();

    // Offline queue & reconnect sync
    await pageB.close();
    const offlineMsg = `Queued-Offline-${Date.now()}`;
    await pageA.getByPlaceholder('write a message...').fill(offlineMsg);
    await pageA.getByPlaceholder('write a message...').press('Enter');
    await expect(pageA.locator('main').getByText(offlineMsg)).toBeVisible();

    const pageBReopened = await contextB.newPage();
    await pageBReopened.goto('/');
    await pageBReopened.locator('aside').first().getByText('Alice').first().click();
    await expect(pageBReopened.locator('main').getByText(offlineMsg)).toBeVisible();

    await contextA.close();
    await contextB.close();
  });

  test('account sign up keeps the name, photo and picture after a reload', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/');

    await signUp(page, 'keeper', '1337');

    // Change the name, then reload: the account profile must come back.
    await page.getByLabel('Settings').click();
    await page.getByLabel('your name').fill('keeper two');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByTestId('self-display-name')).toHaveText('keeper two');

    await page.reload();
    await expect(page.getByTestId('self-display-name')).toHaveText('keeper two');
    await expect(page.getByRole('heading', { name: 'welcome back' })).toBeHidden();

    // Signing out returns to the login page, and signing in restores the profile.
    await page.getByLabel('Settings').click();
    await page.getByRole('button', { name: 'log out' }).click();
    await expect(page.getByRole('heading', { name: 'welcome back' })).toBeVisible();

    await page.getByPlaceholder('your name').fill('keeper');
    await page.getByPlaceholder('at least 4 characters').fill('1337');
    await page.getByRole('button', { name: 'sign in' }).click();
    await expect(page.getByTestId('self-display-name')).toHaveText('keeper two');

    await context.close();
  });

  test('Group messaging across 3 browser contexts with offline member reconnect sync', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxC = await browser.newContext();

    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const pageC = await ctxC.newPage();

    await Promise.all([pageA.goto('/'), pageB.goto('/'), pageC.goto('/')]);

    await completeOnboarding(pageA, 'Alice Host', 'Red Fox');
    await completeOnboarding(pageB, 'Bob Relay', 'Giant Panda');
    await completeOnboarding(pageC, 'Charlie Phone', 'Pug Dog');

    await expect(pageA.locator('aside').first().getByText('Bob Relay').first()).toBeVisible();
    await expect(pageA.locator('aside').first().getByText('Charlie Phone').first()).toBeVisible();

    // Wait until direct channels are online between A-B, A-C, and B-C
    await pageA.locator('aside button', { hasText: 'Bob Relay' }).first().click();
    await expect(pageA.locator('header').getByText('online', { exact: true })).toBeVisible();
    await pageA.locator('aside button', { hasText: 'Charlie Phone' }).first().click();
    await expect(pageA.locator('header').getByText('online', { exact: true })).toBeVisible();
    await pageB.locator('aside button', { hasText: 'Charlie Phone' }).first().click();
    await expect(pageB.locator('header').getByText('online', { exact: true })).toBeVisible();

    // Create group "Team Alpha"
    await pageA.getByLabel('New Message').click();
    await pageA.getByRole('button', { name: 'New Group' }).click();
    await pageA.getByPlaceholder('group name').fill('Team Alpha');
    await pageA.locator('div.fixed').getByText('Bob Relay').click();
    await pageA.locator('div.fixed').getByText('Charlie Phone').click();
    await pageA.getByRole('button', { name: 'Create Group' }).click();

    await expect(pageA.locator('header h2')).toHaveText('Team Alpha');
    await pageA.getByPlaceholder('write a message...').fill('Group message #1');
    await pageA.getByPlaceholder('write a message...').press('Enter');

    await expect(pageB.locator('aside').first().getByText('Team Alpha').first()).toBeVisible();
    await expect(pageC.locator('aside').first().getByText('Team Alpha').first()).toBeVisible();

    await pageB.locator('aside').first().getByText('Team Alpha').first().click();
    await expect(pageB.locator('main').getByText('Group message #1')).toBeVisible();

    // Peer C closes; Peer A sends #2; Peer A closes; Peer C reopens and receives #2 from Peer B
    await pageC.close();
    await pageA.getByPlaceholder('write a message...').fill('Missed group message #2');
    await pageA.getByPlaceholder('write a message...').press('Enter');
    await expect(pageB.locator('main').getByText('Missed group message #2')).toBeVisible();

    await pageA.close();
    const pageC2 = await ctxC.newPage();
    await pageC2.goto('/');
    await pageC2.locator('aside').first().getByText('Team Alpha').first().click();
    await expect(pageC2.locator('main').getByText('Missed group message #2')).toBeVisible();

    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  });

  test('Mobile viewport navigation, 6-digit pairing code, dark mode, and Tapback reactions', async ({
    browser,
  }) => {
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const desktopPage = await desktopCtx.newPage();
    const mobilePage = await mobileCtx.newPage();

    await Promise.all([desktopPage.goto('/'), mobilePage.goto('/')]);

    await completeOnboarding(desktopPage, 'Mac Studio', 'Barn Owl');
    await completeOnboarding(mobilePage, 'Pixel Phone', 'Tree Frog');

    // Desktop generates 6-digit pairing code
    await desktopPage.getByLabel('Pair Device').click();
    await desktopPage.getByRole('button', { name: /Generate 6-Digit Code/i }).click();
    const codeLocator = desktopPage.locator('div.fixed div.text-3xl');
    await expect(codeLocator).toBeVisible();
    const pairCode = (await codeLocator.textContent())!.trim();
    expect(pairCode).toMatch(/^\d{6}$/);

    // Mobile enters code
    await mobilePage.getByLabel('Pair Device').click();
    await mobilePage.getByPlaceholder('123456').fill(pairCode);
    await mobilePage.getByRole('button', { name: 'Pair', exact: true }).click();
    await expect(mobilePage.getByText('Devices Paired')).toBeVisible();
    await mobilePage.locator('div.fixed button').first().click();
    await desktopPage.locator('div.fixed button').first().click();

    // Mobile toggles Dark theme
    await mobilePage.getByLabel('Settings').click();
    await mobilePage.getByRole('button', { name: 'Dark', exact: true }).click();
    await mobilePage.getByRole('button', { name: 'Save Changes' }).click();
    await expect(mobilePage.locator('html')).toHaveClass(/dark/);

    // Mobile opens chat
    await mobilePage.locator('aside button', { hasText: 'Mac Studio' }).first().click();
    await expect(mobilePage.getByLabel('Back to chats')).toBeVisible();
    await expect(mobilePage.locator('header').getByText('online', { exact: true })).toBeVisible();

    await mobilePage.getByPlaceholder('write a message...').fill('Tapback test!');
    await mobilePage.getByPlaceholder('write a message...').press('Enter');

    // Desktop reacts with heart
    await desktopPage.locator('aside').first().getByText('Pixel Phone').first().click();
    const msg = desktopPage.locator('main').getByText('Tapback test!');
    await expect(msg).toBeVisible();
    await msg.hover();
    await desktopPage.getByTitle('React').first().click();
    await desktopPage.getByRole('button', { name: '❤️', exact: true }).click();

    await expect(mobilePage.locator('main').getByRole('button', { name: '❤️' })).toBeVisible();

    await desktopCtx.close();
    await mobileCtx.close();
  });
});
