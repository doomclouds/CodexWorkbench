export const windowsCredentialScript = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class TeamsCredential {
    private const uint Generic = 1;
    private const uint LocalMachine = 2;
    private const int NotFound = 1168;
    private const int MaxSize = 2560;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Credential {
        public uint Flags, Type;
        public string TargetName, Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias, UserName;
    }

    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredReadW(string target, uint type, uint flags, out IntPtr credential);
    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredWriteW(ref Credential credential, uint flags);
    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredDeleteW(string target, uint type, uint flags);
    [DllImport("Advapi32.dll")]
    private static extern void CredFree(IntPtr credential);

    private static IntPtr Find(string target) {
        IntPtr pointer;
        if (CredReadW(target, Generic, 0, out pointer)) return pointer;
        int error = Marshal.GetLastWin32Error();
        if (error == NotFound) return IntPtr.Zero;
        throw new Win32Exception(error);
    }

    public static bool Has(string target) {
        IntPtr pointer = Find(target);
        if (pointer == IntPtr.Zero) return false;
        CredFree(pointer);
        return true;
    }

    public static byte[] Read(string target) {
        IntPtr pointer = Find(target);
        if (pointer == IntPtr.Zero) return null;
        try {
            Credential credential = (Credential)Marshal.PtrToStructure(pointer, typeof(Credential));
            if (credential.CredentialBlobSize == 0 || credential.CredentialBlobSize > MaxSize)
                throw new InvalidOperationException("Invalid credential size.");
            byte[] bytes = new byte[credential.CredentialBlobSize];
            Marshal.Copy(credential.CredentialBlob, bytes, 0, bytes.Length);
            return bytes;
        } finally { CredFree(pointer); }
    }

    public static bool Valid(string value) {
        if (String.IsNullOrEmpty(value) || value.Length > MaxSize) return false;
        foreach (char character in value) {
            if (character < 0x21 || character > 0x7e) return false;
        }
        return true;
    }

    public static void Write(string target, byte[] bytes) {
        if (!Valid(new UTF8Encoding(false, true).GetString(bytes)))
            throw new InvalidOperationException("Invalid credential.");
        IntPtr pointer = Marshal.AllocHGlobal(bytes.Length);
        try {
            Marshal.Copy(bytes, 0, pointer, bytes.Length);
            Credential credential = new Credential {
                Type = Generic,
                TargetName = target,
                UserName = "DEEPSEEK_API_KEY",
                CredentialBlobSize = (uint)bytes.Length,
                CredentialBlob = pointer,
                Persist = LocalMachine
            };
            if (!CredWriteW(ref credential, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
        } finally {
            for (int i = 0; i < bytes.Length; i++) Marshal.WriteByte(pointer, i, 0);
            Marshal.FreeHGlobal(pointer);
            Array.Clear(bytes, 0, bytes.Length);
        }
    }

    public static void WriteInput(string target) {
        using (Stream input = Console.OpenStandardInput())
        using (MemoryStream buffer = new MemoryStream()) {
            input.CopyTo(buffer);
            Write(target, buffer.ToArray());
        }
    }

    public static void WriteText(string target, string value) {
        Write(target, Encoding.UTF8.GetBytes(value));
    }

    public static bool Delete(string target) {
        if (CredDeleteW(target, Generic, 0)) return true;
        int error = Marshal.GetLastWin32Error();
        if (error == NotFound) return false;
        throw new Win32Exception(error);
    }
}
'@

function Show-CredentialDialog {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $form = New-Object System.Windows.Forms.Form
    try {
        $form.Text = 'Luming Teams - DeepSeek API Key'
        $form.StartPosition = 'CenterScreen'
        $form.FormBorderStyle = 'FixedDialog'
        $form.ClientSize = New-Object System.Drawing.Size(440, 162)
        $form.MaximizeBox = $false
        $form.MinimizeBox = $false
        $form.TopMost = $true
        $label = New-Object System.Windows.Forms.Label
        $label.Text = 'Enter a DeepSeek API key. Saving will replace any existing key for this DSH runtime.'
        $label.Location = New-Object System.Drawing.Point(16, 12)
        $label.Size = New-Object System.Drawing.Size(408, 42)
        $field = New-Object System.Windows.Forms.TextBox
        $field.UseSystemPasswordChar = $true
        $field.Location = New-Object System.Drawing.Point(16, 62)
        $field.Size = New-Object System.Drawing.Size(408, 28)
        $field.MaxLength = 2560
        $save = New-Object System.Windows.Forms.Button
        $save.Text = 'Save key'
        $save.Location = New-Object System.Drawing.Point(220, 116)
        $save.Size = New-Object System.Drawing.Size(98, 30)
        $save.Enabled = $false
        $cancel = New-Object System.Windows.Forms.Button
        $cancel.Text = 'Cancel'
        $cancel.Location = New-Object System.Drawing.Point(326, 116)
        $cancel.Size = New-Object System.Drawing.Size(98, 30)
        $save.DialogResult = 'OK'
        $cancel.DialogResult = 'Cancel'
        $field.Add_TextChanged({ $save.Enabled = [TeamsCredential]::Valid($field.Text) })
        $form.Controls.AddRange(@($label, $field, $save, $cancel))
        $form.AcceptButton = $save
        $form.CancelButton = $cancel
        $form.ActiveControl = $field
        if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return 'cancelled' }
        [TeamsCredential]::WriteText($target, $field.Text)
        return 'saved'
    } finally {
        $form.Dispose()
    }
}

switch ($operation) {
    'has' {
        if ([TeamsCredential]::Has($target)) { [Console]::Write('present') } else { [Console]::Write('missing') }
    }
    'read' {
        $bytes = [TeamsCredential]::Read($target)
        if ($null -eq $bytes) { [Console]::Write('missing') } else {
            try { [Console]::Write('read:' + [Convert]::ToBase64String($bytes)) }
            finally { [Array]::Clear($bytes, 0, $bytes.Length) }
        }
    }
    'write' { [TeamsCredential]::WriteInput($target); [Console]::Write('saved') }
    'delete' {
        if ([TeamsCredential]::Delete($target)) { [Console]::Write('deleted') } else { [Console]::Write('missing') }
    }
    'promptUpdate' { [Console]::Write((Show-CredentialDialog)) }
    'promptDelete' {
        if (![TeamsCredential]::Has($target)) { [Console]::Write('missing'); break }
        Add-Type -AssemblyName System.Windows.Forms
        $answer = [System.Windows.Forms.MessageBox]::Show(
            'Delete the saved DeepSeek API key for this DSH runtime?',
            'Luming Teams - DeepSeek API Key',
            [System.Windows.Forms.MessageBoxButtons]::YesNo,
            [System.Windows.Forms.MessageBoxIcon]::Warning,
            [System.Windows.Forms.MessageBoxDefaultButton]::Button2)
        if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { [Console]::Write('cancelled'); break }
        if ([TeamsCredential]::Delete($target)) { [Console]::Write('deleted') } else { [Console]::Write('missing') }
    }
}
`;
