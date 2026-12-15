---
title: "[Flutter]理解GoRouter路由行为"
date: 2026-12-15T04:53:26.407Z
---



理解 GoRouter 的路由行为，关乎整个 Flutter 应用体验，也是构建令人愉快的应用程序的基础。接下来我们会区分 GoRouter 库中“嵌套路由”与其他路由行为的详细讲解。

> 本文以 Android 平台为主要运行环境。浏览器会打破 GoRouter 原有的部分路由规则，文末会说明两者的区别。

## 一、在一切开始之前

我们先了解几个概念。

### 路由（Route）

路由所做的事情可以用一个配置文件来形容：它是**路径模式与页面构建器的配对**，而不是最终栈中的成品。例如：

```dart
path: '/books/:bookId'
// 对应
BookScreen(id: state.pathParameters['bookId'])
```

根据这份配置，我们可以生成栈中的页面。

但路由在 GoRouter 里不只是一个扁平的映射表。`GoRoute` 可以携带子路由，形成一棵路由树。**父路由必须先匹配，子路由才会被考虑。这正是“嵌套”进入画面的地方。**

### 栈（由 Navigator 管理）

栈指的是当前同时存在于导航历史中的页面序列。它是有顺序的：用路由可以生成页面，页面可以进出栈，**栈底是最早的页面，栈顶是用户当前看到的页面**。

需要区分的是：**栈是页面序列这一状态，Navigator 是管理这个栈的组件**。GoRouter 的导航操作，本质上是在改变 Navigator 所管理的页面栈。

## 二、嵌套 vs 平级路由

### GoRouter 如何匹配路由

**GoRouter 的路由定义在一棵树上，而不是一个扁平列表。父路由必须匹配当前位置，其子路由才会被纳入考虑。**

例如，对于位置 `/home/user/12`：

- 父路由 `/home` 必须匹配成功；
- 然后子路由 `user/:userId` 才会去匹配剩余的 `/user/12`，并从中捕获 `userId = 12`。

如果父路由没有匹配上，整条分支都会被跳过。这是嵌套路由在匹配层面的直接体现。

同一层级内还有几条重要规则：

- **先定义先匹配**：同一父路由下，多条路由都能匹配时，使用 `routes` 列表中先声明的那一条；
- **静态路由应放在动态参数路由之前**：`:param` 几乎可以匹配任意单个路径段，如果写在前面，会“吞掉”后面定义的静态路由；
- **`:param` 只匹配一个路径段**，不能跨段匹配；
- **查询参数不参与路径匹配**，应在 `builder` 中通过 `state.uri.queryParameters` 读取；
- **默认大小写敏感**，可通过 `caseSensitive: false` 关闭；
- **通配符/兜底路由应放在末尾**，优先级低于静态段和参数段。

### 在 `go` 中的嵌套路由行为

示例如下。

**嵌套写法**：`context.go('/detail/123')`

```text
→ go_router 算出一条完整匹配链：/ → detail/:id
→ 链上每一级都产出一个 Page，进同一个 Navigator 的页面栈
→ 栈 = [HomePage, DetailPage]     ← 父页面在栈里
```

**平级写法**：

```text
→ 只匹配到 detail/:id 一条
→ 栈 = [DetailPage]               ← 没有父页面
```

对应的代码实现：

**非嵌套**：

```dart
routes: [
  GoRoute(
    path: '/detail/:id',
    builder: (context, state) {
      final id = state.pathParameters['id']!;
      return DetailPage(id: id);
    },
  ),
],
```

**嵌套写法**：

```dart
routes: [
  GoRoute(
    path: '/',
    builder: (context, state) => const HomePage(),
    routes: [
      GoRoute(
        path: 'detail/:id',
        builder: (context, state) {
          final id = state.pathParameters['id']!;
          return DetailPage(id: id);
        },
      ),
    ],
  ),
],
```

主要区别在于：

- **非嵌套**：`context.go('/detail/123')` 后，目标 `DetailPage` 是孤立的，栈为 `[DetailPage]`，不会自动出现 `HomePage`。返回行为由平台和初始路由决定，不能简单说成“退到主屏幕”。
- **嵌套写法**：`context.go('/detail/123')` 后，目标 `DetailPage` 会被附在父路由之上，父路由页面保留在栈中。如果父路由页面当前不在栈中，**GoRouter 会根据匹配链创建祖先路由页面，并将它们一并放入导航栈**。

### 在 `push` 中的嵌套路由行为

理解了 `go`，`push` 其实很简单：

**`push` 只把目标页面压在当前栈顶，不自动带入祖先。**

`push` 决定了它只在当前栈的顶部追加一个页面 entry，而不是像 `go` 那样根据完整路径重建整条祖先链。也就是说，不论一个页面在路由的哪个位置，只要 `push`，当前路由就会被构造出来压在栈顶，并且 Flutter 会为其自动添加返回按钮。

不过需要注意：**普通嵌套 `GoRoute` 中，父页面和子页面是同一个 Navigator 栈里的两个独立全屏页面，子页面并不是嵌入父页面内容区展示的。** 因此，父路由不在栈中时，子页面依然可以正常全屏显示，不会因为“父级容器缺失”而失去 UI 或状态。

真正依赖“外壳容器”的是 `ShellRoute` 场景：如果子页面依赖 Shell 提供的底部导航栏、侧边栏或共享状态，而 Shell 不在栈中，才可能出现上下文缺失的问题。

**总而言之：`go` 会按完整匹配链重建栈，包含祖先路由；`push` 只追加目标页面，不自动带入祖先。** `push` 仍然会走路由匹配和参数解析，只是不重建祖先链，常用于详情页、模态页或临时覆盖等场景。

## 三、特殊路由

### ShellRoute

在普通 `GoRoute` 嵌套中，父页面和子页面共享同一个 Navigator 栈；而 `ShellRoute` 是在路由树中插入一个新的、独立的子 Navigator 层。

需要纠正一个常见误解：**ShellRoute 的 Navigator 层并不是“临时、会随导航切换销毁”的**。在它的子路由之间切换时，Shell 外壳是持久的；只有导航到 Shell 范围之外的路由时，Shell 才可能被移除。

```dart
ShellRoute(
  builder: (context, state, child) { ... },
  routes: [ ... ],
)
```

这里最关键的是 `child` 参数。官方说明：**`child` 是一个已经配置好的 Navigator，专门用来显示匹配到的子路由。**

这意味着：**它在根 Navigator 之下又开了一个独立的子导航层**。现在有两个 Navigator 了：根 Navigator 和 ShellRoute 的子 Navigator。ShellRoute 作为“壳”出现，其 `routes` 参数中的路由由这个子 Navigator 管理。

ShellRoute 解决的常见问题是：底部导航栏、侧边栏这类“在所有子页面之间共享、且不应随子路由切换而重建”的 UI。普通嵌套做不到这一点，因为普通嵌套中父页面是同一栈中的 entry；ShellRoute 通过独立子 Navigator 让外壳固定在屏幕上，只切换内容区。

具体案例：

```dart
ShellRoute(
  builder: (context, state, child) {
    // 这里的内容不会因为子路由切换而变动
    final location = GoRouterState.of(context).uri.path;
    return Scaffold(
      appBar: AppBar(title: const Text('ShellRoute 外壳')),
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: location.endsWith('/two') ? 1 : 0,
        onDestinationSelected: (index) {
          context.go(index == 0 ? '/shell/one' : '/shell/two');
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.looks_one),
            label: '页面一',
          ),
          NavigationDestination(
            icon: Icon(Icons.looks_two),
            label: '页面二',
          ),
        ],
      ),
    );
  },
  routes: [
    GoRoute(
      path: '/shell/one',
      builder: (context, state) => const ShellPage(section: '页面一'),
    ),
    GoRoute(
      path: '/shell/two',
      builder: (context, state) => const ShellPage(section: '页面二'),
    ),
  ],
)
```

### StatefulShellRoute 的进阶作用

`ShellRoute` 本身已经提供了独立的子 Navigator 层，但它没有 `branches` 的概念，也不存在“切换分支时自动保留每个分支栈状态”这回事。这正是 `StatefulShellRoute` 存在的理由。

`StatefulShellRoute` 的核心是 `branches`：每个 `StatefulShellBranch` 拥有自己的 Navigator，从而获得独立的导航历史和状态保持能力。官方文档的表述是：它“为子路由提供独立的 Navigators”，使得构建有状态嵌套导航成为可能。

典型场景就是带 `BottomNavigationBar` 的 UI，每个 Tab 拥有持久的导航状态。

**为什么不能只用一个 Navigator，而是每个 branch 都有独立 Navigator？**

如果所有 Tab 共用同一个 Navigator，那么从“资讯”到“我的”都会进入同一个栈，导航历史会混在一起；也无法保证在“我的”页按下返回时，底部导航栏仍提示“我的”，而上方内容已经变化。每个 branch 独立 Navigator 后，各 Tab 的栈和状态才能互不干扰。

```dart
StatefulShellRoute.indexedStack(
  builder: (context, state, navigationShell) {
    return Scaffold(
      appBar: AppBar(title: const Text('StatefulShellRoute Tab')),
      body: navigationShell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        onDestinationSelected: navigationShell.goBranch,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.newspaper),
            label: '资讯',
          ),
          NavigationDestination(
            icon: Icon(Icons.person),
            label: '我的',
          ),
        ],
      ),
    );
  },
  branches: [
    StatefulShellBranch(
      routes: [
        GoRoute(
          path: '/tabs/news',
          builder: (context, state) => const TabCounterPage(
            title: '资讯 Tab',
            color: Color(0xFFE3F2FD),
          ),
        ),
      ],
    ),
    StatefulShellBranch(
      routes: [
        GoRoute(
          path: '/tabs/profile',
          builder: (context, state) => const TabCounterPage(
            title: '我的 Tab',
            color: Color(0xFFFCE4EC),
          ),
        ),
      ],
    ),
  ],
)
```

### 补充：`parentNavigatorKey` 用于“跳出 Shell”

`ShellRoute` 默认把所有子路由限制在它的子 Navigator 中。如果你希望某个子路由在全屏层级展示，脱离 Shell 外壳，例如详情页覆盖底部导航栏，可以在该子路由上指定 `parentNavigatorKey`，指向根 Navigator 的 key。

官方注释说明：提供与根 Navigator 匹配的 `parentNavigatorKey`，可以让路由显示在根 Navigator 上，而不是 `ShellRoute` 的 Navigator 中。

最小示例：

```dart
final rootNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'root');
final shellNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'shell');

final router = GoRouter(
  navigatorKey: rootNavigatorKey,
  routes: [
    ShellRoute(
      navigatorKey: shellNavigatorKey,
      builder: (context, state, child) => ShellScaffold(child: child),
      routes: [
        GoRoute(
          path: '/a',
          builder: (context, state) => const ScreenA(),
        ),
        GoRoute(
          path: '/b',
          builder: (context, state) => const ScreenB(),
          routes: [
            GoRoute(
              path: 'details',
              parentNavigatorKey: rootNavigatorKey,
              builder: (context, state) => const DetailsScreen(),
            ),
          ],
        ),
      ],
    ),
  ],
);
```

访问 `/b/details` 时，`details` 会被推到根 Navigator 上，因此会全屏覆盖 Shell，包括底部导航栏。

## 四、平台差异提示

开头提到的 Android 与浏览器差异，核心在于“栈的层数”：

- **Android 等客户端**：通常只有 Flutter 内部这一条路由栈，`go` 和 `push` 的行为直接反映 GoRouter 的内部栈规则；
- **浏览器**：存在浏览器自己的 history 栈和 Flutter 内部路由栈两层。用户点击浏览器“后退”走的是 history 栈，不是 Flutter 栈；`push` 也不一定改变地址栏。因此浏览器上的返回行为不能直接拿来推导 Android 上的栈行为。


