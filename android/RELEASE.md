# Elstool Android 发布

只在 `mobile` 分支维护。在已推送的手机分支提交上打标签，禁止把这套发布改动合到 ESA 生产分支。

## 应用内更新（1.0.6 起）

- 1.0.5 及以前的用户先按旧方式覆盖安装一次。之后从首页点“立即更新”，在应用内下载，最后由 Android 系统确认安装。支持 Android 8.0 及以上，首次可能需要开启“允许来自此来源的应用”。各厂商提示会有差异。
- `apk/updates.js` 读取正式 Release 的版本、大小、摘要和说明。`apk/panel.*` 控制进度、后台下载、取消、重试与忽略。忽略只影响该版本的自动提醒，仍可手动检查。
- `android/MainActivity.java` 限制仅本地首页可调用更新。`android/AppUpdate.java` 由版本拼出固定的 GitHub 下载地址，系统 DownloadManager 下载，回到首页恢复状态。校验大小、GitHub 提供的 SHA-256、包名、版本及签名。通过后使用 PackageInstaller，保留系统确认。无需公共存储权限，安装成功或下次新版启动时清理缓存。
- 换仓库时同时核对原生下载地址、WebView 网络白名单、构建限制、版本元数据和工作流。下载仍依赖 GitHub 及附件分发域名可达。若手机禁用下载管理器或安装受设备策略限制，先解除限制。
- 真机验收时用相同签名的较低测试版本升级到更高版本，覆盖前台、关闭弹窗、换工具、拒绝授权及再次安装场景。测试设备先备份，不能用真实用户数据做降级试验。

## 一次性配置

在 GitHub 仓库的 Settings → Secrets and variables → Actions 配置两个 Actions Secrets。旧工作流只取本机已签名包，没有用 GitHub Secrets。以下名称为本次流程的约定。

- `ANDROID_KEYSTORE_BASE64` 是这台电脑 `%LOCALAPPDATA%\ElstoolSigning\elstool.p12` 的标准 Base64。
- `ANDROID_KEYSTORE_PASSWORD` 使用同一目录中 `password.txt` 的原口令。别名为 `elstool`，原始 PKCS12 的密钥和文件共用口令。不要创建新密钥。
- 仅在已授权这台机器上传到你自己的私有 Actions Secrets 后执行下面命令。需要已安装 GitHub CLI 并登录具备 Secrets 管理权限的账号。内容走标准输入，不要在终端或聊天中打印密钥或口令。

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'ElstoolSigning'
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $dir 'elstool.p12'))) | gh secret set ANDROID_KEYSTORE_BASE64 -R insomnia8848/elstool
[IO.File]::ReadAllText((Join-Path $dir 'password.txt')).TrimEnd() | gh secret set ANDROID_KEYSTORE_PASSWORD -R insomnia8848/elstool
gh secret list -R insomnia8848/elstool
```

建议在 Rulesets 限制 `apk-v*` 的创建、修改与删除权限，并保护 mobile 分支。发布者必须可信，因为标签指向的工作流本身也可能被修改。工作流内置的 GITHUB_TOKEN 需允许 contents: write。若不允许密钥进入 GitHub，仍可本机签名、手动上传附件，自动签名步骤将停止。

## 发布步骤

从仓库根目录执行。版本由标签派生，不需要手工同步多个文件。`apk/app.json` 是无标签本地构建的默认版本。版本各段范围为 0–999，无前导零。versionCode = X × 1000000 + Y × 1000 + Z。

```powershell
git switch mobile
git pull --ff-only origin mobile
# 完成并提交本次改动后
git push origin mobile
$tag = 'apk-v1.0.7'
if ((git rev-parse HEAD) -ne (git rev-parse origin/mobile)) { throw '请先同步 mobile' }
git tag -a $tag -m $tag HEAD
if ($LASTEXITCODE -eq 0) { git push origin "refs/tags/$tag" }
```

只有新建的数字三段标签触发构建。普通分支推送、强制移动标签和删除标签都不会发布。提交须在 origin/mobile 的历史上。发布前复查所有页的 Release，拒绝相同标签（含草稿）和低于或等于正式版的版本。打包时只改变工作目录产物中的版本，使用原包名和原签名证书。更新源只认公开正式版及附件 Elstool.apk。

## 本地验证与上线验收

- `node --test apk/updates.test.cjs android/release.test.cjs` 离线模拟检查、签名约束、版本比较与重复发布保护。
- `node android/build.cjs --tag apk-v1.0.7` 以参数模拟构建，不创建 Git 标签。使用原有 Windows 打包环境与原密钥，输出至 `releases/apk-v1.0.7/Elstool.apk`。本机验证不要调用真正的 publish。
- GitHub Actions → Android release。检查标签、提交 SHA、签名校验和最终步骤；摘要会给出下载链接和 SHA-256。Releases 应显示正式版本，附件名固定为 Elstool.apk。用上一版检查更新。测试机覆盖安装前先备份数据，确认存档仍在，无须卸载。
- 若失败，先检查 Secrets、构建日志、标签归属和版本。已经正式发布的版本不修改、不删除、不替换附件。若上传中断并留下草稿，先人工核查草稿，再决定是否清理未发布草稿并重跑。若已正式发布且校验异常，使用更高版本修复。
- 工作流不推送任何分支，不修改 ESA。生产站点继续绑定 main。不要重新上传历史签名包作为新版本。
