import { existsSync } from 'fs';
import path from 'path';
import { tl } from '../../shared/i18n';
import { InstallationRuntime } from './InstallationRuntime';

export type FileOperationType = 'extract' | 'read' | 'write';

export type FileOperation = {
  type: FileOperationType;
  mod: string;
};

export type FileStatus = {
  data: Buffer | null;
  exists: boolean;
  extracted: boolean;
  filePath: string;
  gameFile: boolean | null;
  modified: boolean;
  operations: FileOperation[];
};

// the form in which FileManager tracks (and reports) file paths
function normalizeFilePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').toLowerCase();
}

export class FileManager {
  private files: Record<string, FileStatus> = {};
  constructor(private runtime: InstallationRuntime) {}

  private get(filePath: string): FileStatus {
    const normalizedFilePath = normalizeFilePath(filePath);
    if (this.files[normalizedFilePath] == undefined) {
      return (this.files[normalizedFilePath] = {
        data: null,
        exists: false,
        extracted: false,
        filePath: normalizedFilePath,
        gameFile: null,
        modified: false,
        operations: [],
      });
    }
    return this.files[normalizedFilePath];
  }

  public extracted(filePath: string): boolean {
    return this.get(filePath).extracted;
  }

  public exists(filePath: string): boolean {
    return this.get(filePath).exists;
  }

  public modified(filePath: string): boolean {
    return this.get(filePath).modified;
  }

  // whether a vanilla version of this file exists in the game data
  public async gameFile(filePath: string): Promise<boolean> {
    const fileStatus = this.get(filePath);
    if (fileStatus.gameFile != null) {
      return fileStatus.gameFile;
    }
    let isGameFile: boolean;
    if (this.runtime.options.isPreExtractedData) {
      isGameFile = existsSync(
        path.resolve(
          this.runtime.options.preExtractedDataPath,
          fileStatus.filePath,
        ),
      );
    } else {
      try {
        isGameFile = await this.runtime.BridgeAPI.isGameFile(
          fileStatus.filePath,
        );
      } catch {
        return false;
      }
    }
    fileStatus.gameFile = isGameFile;
    return isGameFile;
  }

  public async extract(filePath: string, mod: string): Promise<void> {
    const fileStatus = this.get(filePath);
    fileStatus.operations.push({ mod, type: 'extract' });
    fileStatus.exists = true;
    fileStatus.extracted = true;
  }

  public async read(filePath: string, mod: string): Promise<void> {
    const fileStatus = this.get(filePath);
    fileStatus.operations.push({ mod, type: 'read' });
  }

  // In direct mode, uninstalling restores every modified file that was
  // extracted from the game and deletes the rest (treating them as created by
  // a mod). A mod that overwrites a vanilla file without reading it first
  // (e.g. writeTxt or copyFile) never extracts it, so record it here.
  private async flagOverwrittenGameFile(fileStatus: FileStatus): Promise<void> {
    if (!this.runtime.options.isDirectMode || fileStatus.extracted) {
      return;
    }
    // the first write already decided whether this is a game file
    if (fileStatus.operations.some((op) => op.type === 'write')) {
      return;
    }
    if (await this.gameFile(fileStatus.filePath)) {
      fileStatus.extracted = true;
    }
  }

  public async write(filePath: string, mod: string): Promise<void> {
    const fileStatus = this.get(filePath);
    await this.flagOverwrittenGameFile(fileStatus);

    if (
      // if the mod is writing a file that it has never read or written
      !fileStatus.operations
        .filter((op) => op.mod === mod)
        .some((op) => op.type === 'read' || op.type === 'write')
    ) {
      const modsThatWroteThisFile = fileStatus.operations
        .filter((op) => op.mod !== mod && op.type === 'write')
        .map((op) => op.mod);
      // if some other mod wrote to this file first
      // then this mod could be overwriting changes
      if (modsThatWroteThisFile.length > 0) {
        this.runtime.console.warn(
          tl('worker.fileManager.writeWithoutRead.conflict', {
            mod,
            filePath: fileStatus.filePath,
            mods: modsThatWroteThisFile.join(', '),
          }),
        );
      }
      // otherwise, this mod could be overwriting game updates
      else if (
        // if the file is a text file
        (fileStatus.filePath.endsWith('.txt') ||
          fileStatus.filePath.endsWith('.json')) &&
        // and it's part of the game
        (await this.gameFile(filePath))
      ) {
        this.runtime.console.warn(
          tl('worker.fileManager.writeWithoutRead.noConflict', {
            mod,
            filePath: fileStatus.filePath,
          }),
        );
      }
    }

    fileStatus.operations.push({ mod, type: 'write' });
    fileStatus.exists = true;
    fileStatus.modified = true;
  }

  public setData(filePath: string, data: Buffer): void {
    const fileStatus = this.get(filePath);
    fileStatus.data = data;
    fileStatus.exists = true;
  }

  public getData(filePath: string): Buffer | null {
    return this.get(filePath).data;
  }

  public getModifiedFiles(): Array<{ filePath: string; data: Buffer }> {
    return Object.entries(this.files)
      .filter(
        (entry): entry is [string, FileStatus & { data: Buffer }] =>
          entry[1].modified && entry[1].data != null,
      )
      .map(([filePath, fileStatus]) => ({
        filePath,
        data: fileStatus.data,
      }));
  }
}
