# AGENTS.md

本文件是给在本仓库中工作的 agent 的项目级约定。与 `~/.dsh/AGENTS.md`（跨项目偏好）冲突时，以更具体的一条为准。

## pwn.hust.college 平台凭据

- API token（`ctfd_...`）保存在 macOS 登录钥匙串，service 名为 `pwnhust-token`，不写进仓库、不写进任何明文文件：

  ```bash
  export PWNHUST_TOKEN="$(security find-generic-password -s pwnhust-token -w 2>/dev/null)"
  export PWNHUST_KEY="$HOME/.ssh/key"
  ```

- 读取前提：登录钥匙串已解锁；首次读取可能需要用户在 GUI 里点授权。
- 读取失败（退出码非 0 或结果为空）时，直接请用户提供 token；不要枚举钥匙串、不要猜测条目名。
- token 只用于该平台的 API（查询挑战、提交 flag）。不要回显、不要写日志/文件、不要放进命令行参数；在同一个 shell 里通过环境变量传递。
- 提交 flag 用数字 `challenge_id`（如 Level 2.0 为 826），启动挑战用字符串 slug（如 `level-2-0`），两者不要混用。
- 启动容器会替换账号当前的容器，执行前先说明。

## 远端环境注意

- `/home/hacker` 跨挑战持久，动手前先看有没有已有脚本（例如 `exp_l2.py`），不要覆盖用户文件；临时调试文件用完删除。
- 该平台挑战常用 pwntools 的 `process()`，其 stdin 可能是 pty：不带换行的 `send()` 会被 canonical mode 卡住，菜单交互统一用 `sendline()`。
