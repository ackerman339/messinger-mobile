import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const React = require('react');
const source = fs.readFileSync(
  new URL('../components/conversations-list.tsx', import.meta.url),
  'utf8',
);
const code = ts.transpileModule(source, {
  fileName: 'conversation-list.tsx',
  compilerOptions: {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
const headerSource = fs.readFileSync(
  new URL('../components/chat-header.tsx', import.meta.url),
  'utf8',
);
const headerCode = ts.transpileModule(headerSource, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

const contactTypesSource = fs.readFileSync(new URL('../types/contact.ts', import.meta.url), 'utf8');
const contactTypesCode = ts.transpileModule(contactTypesSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const contactTypes = { exports: {} };
new Function('exports', contactTypesCode)(contactTypes.exports);

const listStateSource = fs.readFileSync(new URL('../services/conversation-list-state.ts', import.meta.url), 'utf8');
const listStateCode = ts.transpileModule(listStateSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const listState = { exports: {} };
new Function('exports', listStateCode)(listState.exports);

const searchCode = ts.transpileModule(
  fs.readFileSync(new URL('../hooks/use-conversation-search.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } },
).outputText;

function Statuses() {
  return React.createElement('section', null, 'statuses fixture');
}
function Calls() {
  return React.createElement('section', null, 'calls fixture');
}
function Contacts() {
  return React.createElement('section', null, 'contacts fixture');
}
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}
function fixture({ conversations = [], contacts = new Map() } = {}) {
  let selected = 'chats';
  const feed = { own: { unseen: true }, others: [] };
  let query = '';
  let paginationRequests = 0;
  let paginationEnabled;
  const hooks = {
    useState: (initial) =>
      initial === 'chats'
        ? [
            selected,
            (value) => {
              selected = value;
            },
          ]
        : [query, (value) => { query = value; }],
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
    useCallback: (fn) => fn,
    useEffect() {},
    useLayoutEffect() {},
  };
  const context = {
    conversations: new Map(conversations.map((item) => [item.id, item])),
    activeConversation: null,
    loadingConversations: false,
    hasMoreConversations: true,
    handleCurrentConversation() {},
    loadMoreConversations() { paginationRequests += 1; },
    handleNewConversation() {},
  };
  function dependency(name) {
    if (name === 'react') return hooks;
    if (name.endsWith('/group-call-controls')) return { GroupCallButtons: () => null };
    if (name.endsWith('/call-buttons')) return { CallButtons: () => null };
    if (name === './header-button') return { HeaderButton: () => null };
    if (name.includes('/lib/utils')) return {};
    if (name.endsWith('/hooks/use-statuses')) return { useStatuses: () => feed };
    if (name === './statuses-panel') return { StatusesPanel: Statuses };
    if (name.includes('contacts-list')) return { ContactsList: Contacts };
    if (name.includes('call-history-list')) return { CallHistoryList: Calls };
    if (name.includes('chat-menu'))
      return { ChatMenu: () => React.createElement('button', null, 'Menu') };
    if (name.includes('contacts-context')) return { useContactsContext: () => ({ contacts }) };
    if (name.endsWith('/types/contact')) return contactTypes.exports;
    if (name.endsWith('/services/conversation-list-state')) return listState.exports;
    if (name.endsWith('/hooks/use-conversation-search')) return search.exports;
    if (name.includes('chat-context')) return { useChatContext: () => context };
    if (name.includes('user-context'))
      return { useUserContext: () => ({ user: { id: 'alice' } }) };
    if (name.includes('use-infinite-scroll'))
      return {
        useInfiniteScrollSentinel: (options) => {
          paginationEnabled = options.enabled;
          return null;
        },
      };
    if (name === 'react-native')
      return {
        FlatList: 'FlatList',
        Pressable: 'Pressable',
        View: 'View',
        ActivityIndicator: 'ActivityIndicator',
      };
    if (name === 'tamagui')
      return {
        Avatar: Object.assign(() => null, { Fallback: 'AvatarFallback', Image: 'AvatarImage' }),
        Button: 'Button',
        Text: 'Text',
        XStack: 'XStack',
        YStack: 'YStack',
        Input: 'Input',
      };
    if (name === 'lucide-react-native')
      return { CircleDashed: 'CircleDashed', ContactRound: 'ContactRound', MessagesSquare: 'MessagesSquare', Phone: 'Phone' };
    if (name.includes('lib/constants'))
      return { COLORS: { accent: '#54a9eb', 'text-secondary': '#707579' } };
    if (name.startsWith('@')) return {};
    return require(name);
  }
  const search = { exports: {} };
  new Function('require', 'module', 'exports', searchCode)(dependency, search, search.exports);
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(
    dependency,
    module,
    module.exports,
  );
  const header = { exports: {} };
  new Function('require', 'module', 'exports', headerCode)(dependency, header, header.exports);
  return {
    render() {
      const section = module.exports.ConversationList();
      return section.type(section.props);
    },
    feed,
    renderHeader(conversation) {
      context.activeConversation = conversation;
      return header.exports.ChatHeader();
    },
    paginationEnabled: () => paginationEnabled,
    paginationRequests: () => paginationRequests,
  };
}
test('mobile bottom navigation switches between conversations, calls, contacts and statuses', () => {
  const view = fixture();
  let tree = view.render();
  const tabs = nodes(tree).filter(
    (node) => node.props?.accessibilityRole === 'tab',
  );
  assert.equal(tabs.length, 4);
  assert.equal(tabs[3].props.accessibilityLabel, 'Estados');
  const bar = nodes(tree).find((node) => node.props?.accessibilityRole === 'tablist');
  assert.equal(tree.props.children.at(-1), bar);
  assert.equal(tabs[0].props.style.alignItems, 'center');
  assert.equal(tabs[0].props.children[0].props.children[0].type, 'MessagesSquare');
  assert.equal(tabs[0].props.children[1].props.children, 'Chats');
  assert.equal(tabs[2].props.accessibilityLabel, 'Contactos');
  assert.equal(tabs[0].props.accessibilityState.selected, true);
  assert.equal(tabs[1].props.accessibilityLabel, 'Llamadas');
  assert.equal(
    nodes(tree).some((node) => node.type === Calls),
    false,
  );
  tabs[1].props.onPress();
  tree = view.render();
  assert.ok(nodes(tree).some((node) => node.type === Calls));
  assert.ok(nodes(tree).some((node) => node.props?.display === 'none'));
  tabs[2].props.onPress();
  tree = view.render();
  assert.ok(nodes(tree).some((node) => node.type === Contacts));
  assert.ok(!nodes(tree).some((node) => node.type === Calls));
  tabs[3].props.onPress();
  tree = view.render();
  assert.ok(nodes(tree).some((node) => node.type === Statuses));
  assert.ok(!nodes(tree).some((node) => node.type === Contacts));
  const chats = nodes(tree).find(
    (node) => node.props?.accessibilityLabel === 'Chats',
  );
  chats.props.onPress();
  tree = view.render();
  assert.equal(
    nodes(tree).some((node) => node.type === Calls),
    false,
  );
});

test('conversation rows use the saved contact name only for private chats', () => {
  const privateChat = {
    id: 'private',
    type: 'PRIVATE',
    updatedAt: '2026-11-20T12:00:00Z',
    members: [
      { userId: 'alice' },
      { userId: 'bob', username: 'Roberto' },
    ],
  };
  const group = { ...privateChat, id: 'group', type: 'GROUP', name: 'Equipo' };
  const contacts = new Map([['bob', { name: 'Beto', username: 'Roberto' }]]);
  const view = fixture({ contacts, conversations: [privateChat, group] });

  function rowText(conversation) {
    const tree = view.render();
    const list = nodes(tree).find((node) => node.type === 'FlatList');
    const row = list.props.renderItem({ item: conversation });
    return nodes(row.type(row.props)).map((node) => node.props?.children);
  }

  assert.ok(rowText(privateChat).includes('Beto'));
  assert.ok(rowText(group).includes('Equipo'));
  assert.ok(!rowText(group).includes('Beto'));
  contacts.delete('bob');
  assert.ok(rowText(privateChat).includes('Roberto'));
});


test('chat rows and headers show the participant image and fall back after removal', () => {
  const avatarUrl = 'https://r2.example.test/avatars/peer.png';
  const participant = { userId: 'bob', username: 'Roberto', avatarUrl };
  const privateChat = {
    id: 'private',
    type: 'PRIVATE',
    updatedAt: '2026-11-20T12:00:00Z',
    members: [{ userId: 'alice' }, participant],
  };
  const group = { ...privateChat, id: 'group', type: 'GROUP', name: 'Equipo' };
  const contacts = new Map();
  const view = fixture({ contacts, conversations: [privateChat, group] });

  function renderedRow(conversation) {
    const tree = view.render();
    const list = nodes(tree).find((node) => node.type === 'FlatList');
    const row = list.props.renderItem({ item: conversation });
    return row.type(row.props);
  }

  function avatarSrc(tree) {
    return nodes(tree).find((node) => node.type === 'AvatarImage')?.props.source.uri;
  }

  assert.equal(avatarSrc(renderedRow(privateChat)), avatarUrl);
  assert.equal(avatarSrc(view.renderHeader(privateChat)), avatarUrl);
  assert.equal(avatarSrc(renderedRow(group)), undefined);
  assert.equal(avatarSrc(view.renderHeader(group)), undefined);

  contacts.set('bob', { avatarUrl });
  participant.avatarUrl = null;
  assert.equal(avatarSrc(renderedRow(privateChat)), undefined);
  assert.equal(avatarSrc(view.renderHeader(privateChat)), undefined);
});

test('the conversation search uses names and cached message text', () => {
  const members = [{ userId: 'alice', username: 'Mi usuario' }, { userId: 'bob', username: 'Roberto' }];
  const conversations = [
    {
      id: 'private', type: 'PRIVATE', updatedAt: '2026-11-21', members,
      lastMessage: { type: 'MESSAGE', content: '¿Revisaste la cotización?' },
      messages: [{ type: 'MESSAGE', content: 'La reunión quedó para el jueves' }],
    },
    {
      id: 'group', type: 'GROUP', name: 'Equipo Noche', updatedAt: '2026-11-20', members,
      lastMessage: { type: 'CALL_END', content: 'Llamada finalizada' },
      messages: [
        { type: 'MESSAGE', content: 'Confirmamos la reunión' },
        { type: 'MESSAGE', content: 'Listo para la reunión' },
      ],
    },
    {
      id: 'old-group', type: 'GROUP', name: 'Archivo', updatedAt: '2026-11-19',
      members: [{ ...members[1], softDeletedAt: '2026-11-20' }],
    },
  ];
  const contacts = new Map([['bob', { name: 'Béto Pérez', username: 'Roberto' }]]);
  const view = fixture({ contacts, conversations });

  for (const [query, expected] of [
    ['  BETO perez ', ['private', 'group']],
    ['roberto', ['private', 'group']],
    ['noche', ['group']],
    ['  REUNION ', ['private', 'group']],
    ['COTIZACION', ['private']],
    ['jueves', ['private']],
    ['llamada finalizada', []],
    ['Mi usuario', []],
    [' ', ['private', 'group', 'old-group']],
  ]) {
    const search = nodes(view.render()).find((node) => node.props?.placeholder === 'Buscar conversaciones');
    search.props.onChangeText(query);
    const rendered = view.render();
    const list = nodes(rendered).find((node) => node.type === 'FlatList');
    assert.deepEqual(list?.props.data.map(({ id }) => id) ?? [], expected);
    if (query.trim()) list?.props.onEndReached();
    if (expected.length === 0) {
      assert.ok(nodes(rendered).some((node) => node.props?.label === 'No se encontraron conversaciones'));
    }
    assert.equal(view.paginationRequests(), 0);
  }
});

test('the new-status dot reflects unread contacts on every tab and uses the feed shown in Estados', () => {
  const view = fixture();
  const statusTab = () => nodes(view.render()).find((node) => node.props?.accessibilityLabel?.startsWith('Estados'));
  const hasDot = () => nodes(statusTab()).some((node) => node.props?.className?.includes('bg-blue-600'));

  assert.equal(statusTab().props.accessibilityLabel, 'Estados');
  assert.equal(hasDot(), false);
  view.feed.others = [{ unseen: true }, { unseen: false }];
  assert.equal(statusTab().props.accessibilityLabel, 'Estados, hay estados nuevos');
  assert.equal(hasDot(), true);
  statusTab().props.onPress();
  const panel = nodes(view.render()).find((node) => node.type === Statuses);
  assert.equal(panel.props.feed, view.feed);
  assert.equal(hasDot(), true);
  view.feed.others[0].unseen = false;
  assert.equal(statusTab().props.accessibilityLabel, 'Estados');
  assert.equal(hasDot(), false);
});
