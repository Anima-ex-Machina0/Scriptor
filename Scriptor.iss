#ifndef AppVersion
  #define AppVersion "1.2.1"
#endif

[Setup]
AppId={{A57D7509-C8FC-4FAB-9721-BF63F96BF51A}
AppName=Scriptor
AppVersion={#AppVersion}
AppPublisher=Anima ex Machina
AppCopyright=Copyright © 2026 Anima ex Machina
VersionInfoVersion={#AppVersion}
DefaultDirName={code:DefaultInstallDirectory}
DisableWelcomePage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
MinVersion=10.0.19045
ArchitecturesAllowed=x86compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=UseNativeMode
UninstallDisplayIcon={app}\Scriptor.exe
UsePreviousAppDir=no
RestartApplications=no
SetupIconFile=assets\scriptor.ico
OutputDir={#OutputPath}
OutputBaseFilename=Scriptor-Setup-{#AppVersion}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
#ifdef SignedRelease
SignTool=scriptor
SignedUninstaller=yes
SignedUninstallerDir={#SigningDirectory}
#endif

[Languages]
Name: en; MessagesFile: "compiler:Default.isl"
Name: ru; MessagesFile: "compiler:Languages\Russian.isl"

[CustomMessages]
en.ModeTitle=Installation type
en.ModePrompt=Choose how to install Scriptor.
en.NativeMode=Standard installation with a Start menu shortcut and an uninstaller
en.PortableMode=Portable copy with documents and settings in its Data folder
en.ModeConflict=This folder contains Scriptor in the other installation mode. Choose a different folder.
en.WebViewPrompt=Microsoft Edge WebView2 Runtime is required to open Scriptor.
en.WebViewDownload=Download and install WebView2 from Microsoft (internet required)
en.WebViewSkip=Skip for now. Install WebView2 before starting Scriptor.
en.WebViewInstalling=Installing Microsoft Edge WebView2 Runtime…
en.WebViewError=WebView2 installation failed (%1). Check your connection or go back and skip this step.
en.FinishedMissing=Scriptor files are ready. Install Microsoft Edge WebView2 Runtime before opening the app.
en.WebViewLink=Open the Microsoft WebView2 download page
ru.ModeTitle=Тип установки
ru.ModePrompt=Выберите, как установить Scriptor.
ru.NativeMode=Обычная установка с ярлыком в меню «Пуск» и возможностью удаления
ru.PortableMode=Портативная копия с черновиками и настройками в папке Data
ru.ModeConflict=В этой папке уже есть Scriptor в другом режиме установки. Выберите другую папку.
ru.WebViewPrompt=Для запуска Scriptor нужен Microsoft Edge WebView2 Runtime.
ru.WebViewDownload=Скачать и установить WebView2 с серверов Microsoft (нужен интернет)
ru.WebViewSkip=Пропустить. Установить WebView2 позже, перед запуском Scriptor.
ru.WebViewInstalling=Устанавливается Microsoft Edge WebView2 Runtime…
ru.WebViewError=Не удалось установить WebView2 (%1). Проверьте подключение или вернитесь назад и пропустите этот шаг.
ru.FinishedMissing=Файлы Scriptor готовы. Перед запуском установите Microsoft Edge WebView2 Runtime.
ru.WebViewLink=Открыть страницу загрузки WebView2 у Microsoft

[Files]
Source: "{#Bootstrapper}"; DestDir: "{tmp}"; DestName: "MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy
Source: "{#X64Exe}"; DestDir: "{app}"; DestName: "Scriptor.exe"; Flags: ignoreversion; Check: IsX64Compatible
Source: "{#X86Exe}"; DestDir: "{app}"; DestName: "Scriptor.exe"; Flags: ignoreversion; Check: UseX86
Source: "{#WebViewLicense}"; DestDir: "{app}"; Flags: ignoreversion
Source: "LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
Source: "THIRD-PARTY-NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "vendor\bidi-js\LICENSE.txt"; DestDir: "{app}\vendor\bidi-js"; Flags: ignoreversion
Source: "hyphenation\hyph-ru.tex"; DestDir: "{app}\hyphenation"; Flags: ignoreversion
Source: "hyphenation\LPPL-1.3c.txt"; DestDir: "{app}\hyphenation"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Scriptor"; Filename: "{app}\Scriptor.exe"; WorkingDir: "{app}"; Check: UseNativeMode

[INI]
Filename: "{app}\portable.ini"; Section: "Scriptor"; Key: "Portable"; String: "1"; Check: UsePortableMode

[Run]
Filename: "{app}\Scriptor.exe"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,Scriptor}"; Flags: nowait postinstall skipifsilent unchecked; Check: WebViewInstalled
Filename: "https://developer.microsoft.com/microsoft-edge/webview2/"; Description: "{cm:WebViewLink}"; Flags: shellexec nowait postinstall skipifsilent unchecked; Check: WebViewMissing

[Code]
const
  WebViewClient = 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  WebViewSetup = 'MicrosoftEdgeWebview2Setup.exe';

var
  ModePage, WebViewPage: TInputOptionWizardPage;
  WebViewProgress: TOutputProgressWizardPage;
  PreviousPortableMode: Boolean;
  PreviousDefaultDirectory: String;

function ReadWebViewVersion(Root: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(Root, WebViewClient, 'pv', Version) and
    (Trim(Version) <> '') and (Trim(Version) <> '0.0.0.0');
end;

function WebViewInstalled: Boolean;
begin
  Result := ReadWebViewVersion(HKLM32) or ReadWebViewVersion(HKCU);
end;

function WebViewMissing: Boolean;
begin
  Result := not WebViewInstalled;
end;

function UseX86: Boolean;
begin
  Result := not IsX64Compatible;
end;

function UsePortableMode: Boolean;
begin
  if ModePage = nil then
    Result := ExpandConstant('{param:PORTABLE|0}') = '1'
  else
    Result := ModePage.SelectedValueIndex = 1;
end;

function UseNativeMode: Boolean;
begin
  Result := not UsePortableMode;
end;

function DefaultInstallDirectory(Param: String): String;
begin
  if UsePortableMode then
    Result := ExpandConstant('{src}\Scriptor-Portable')
  else
    Result := ExpandConstant('{localappdata}\Programs\Scriptor');
end;

procedure InitializeWizard;
begin
  PreviousPortableMode := UsePortableMode;
  ModePage := CreateInputOptionPage(wpWelcome, CustomMessage('ModeTitle'),
    CustomMessage('ModePrompt'), '', True, False);
  ModePage.Add(CustomMessage('NativeMode'));
  ModePage.Add(CustomMessage('PortableMode'));
  ModePage.Values[Ord(PreviousPortableMode)] := True;
  PreviousDefaultDirectory := DefaultInstallDirectory('');

  WebViewPage := CreateInputOptionPage(wpSelectDir, 'Microsoft Edge WebView2',
    CustomMessage('WebViewPrompt'), '', True, False);
  WebViewPage.Add(CustomMessage('WebViewDownload'));
  WebViewPage.Add(CustomMessage('WebViewSkip'));
  WebViewPage.Values[0] := True;
  WebViewProgress := CreateOutputProgressPage('Microsoft Edge WebView2', CustomMessage('WebViewInstalling'));
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = WebViewPage.ID) and WebViewInstalled;
end;

function NextButtonClick(PageID: Integer): Boolean;
var
  Directory: String;
begin
  Result := True;
  if PageID = ModePage.ID then begin
    Directory := DefaultInstallDirectory('');
    if (ExpandConstant('{param:DIR|}') = '') and
       ((UsePortableMode <> PreviousPortableMode) or
        (CompareText(WizardForm.DirEdit.Text, PreviousDefaultDirectory) = 0)) then
      WizardForm.DirEdit.Text := Directory;
    PreviousDefaultDirectory := Directory;
    PreviousPortableMode := UsePortableMode;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Directory: String;
  Code: Integer;
  Download: Boolean;
begin
  Result := '';
  Directory := AddBackslash(WizardDirValue);
  if (UseNativeMode and FileExists(Directory + 'portable.ini')) or
     (UsePortableMode and FileExists(Directory + 'unins000.exe')) then begin
    Result := CustomMessage('ModeConflict');
    exit;
  end;
  if WebViewInstalled then begin
    Log('Using existing Microsoft Edge WebView2 Runtime.');
    exit;
  end;
  if WizardSilent then
    Download := ExpandConstant('{param:WEBVIEW|0}') = '1'
  else
    Download := WebViewPage.SelectedValueIndex = 0;
  if not Download then begin
    Log('WebView2 installation was skipped.');
    exit;
  end;

  WebViewProgress.SetText(CustomMessage('WebViewInstalling'), '');
  WebViewProgress.SetProgress(0, 1);
  WebViewProgress.Show;
  try
    ExtractTemporaryFile(WebViewSetup);
    if not Exec(ExpandConstant('{tmp}\') + WebViewSetup, '/silent /install', '',
      SW_HIDE, ewWaitUntilTerminated, Code) then
      Result := FmtMessage(CustomMessage('WebViewError'), [SysErrorMessage(Code)])
    else if not WebViewInstalled then
      Result := FmtMessage(CustomMessage('WebViewError'), [IntToStr(Code)]);
  finally
    WebViewProgress.Hide;
  end;
end;

procedure CurPageChanged(PageID: Integer);
begin
  if (PageID = wpFinished) and WebViewMissing then
    WizardForm.FinishedLabel.Caption := CustomMessage('FinishedMissing');
end;
