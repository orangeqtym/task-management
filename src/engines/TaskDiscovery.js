const fs = require('fs-extra');
const path = require('path');
const chokidar = require('chokidar');
const { marked } = require('marked');
const matter = require('gray-matter');
const { v4: uuidv4 } = require('uuid');

class TaskDiscovery {
  constructor(config) {
    this.config = config;
    this.watchers = new Map();
    this.taskQueue = [];
  }

  async initialize() {
    console.log('Initializing Task Discovery Engine...');
    
    // Ensure all task folders exist
    for (const folder of Object.values(this.config.task_folders)) {
      await fs.ensureDir(folder);
    }

    this.startWatchers();
    await this.scanExistingTasks();
  }

  startWatchers() {
    const foldersToWatch = [
      this.config.task_folders.feature_requests,
      this.config.task_folders.bugs,
      this.config.task_folders.improvements
    ];

    foldersToWatch.forEach(folder => {
      const watcher = chokidar.watch(folder, {
        ignored: /^\./, 
        persistent: true,
        ignoreInitial: false
      });

      watcher
        .on('add', filePath => this.handleNewTask(filePath))
        .on('change', filePath => this.handleTaskUpdate(filePath))
        .on('unlink', filePath => this.handleTaskDeletion(filePath));

      this.watchers.set(folder, watcher);
      console.log(`Watching folder: ${folder}`);
    });
  }

  async scanExistingTasks() {
    console.log('Scanning for existing tasks...');
    const folders = [
      this.config.task_folders.feature_requests,
      this.config.task_folders.bugs,
      this.config.task_folders.improvements
    ];

    for (const folder of folders) {
      const files = await fs.readdir(folder);
      for (const file of files) {
        if (this.isTaskFile(file)) {
          const filePath = path.join(folder, file);
          await this.processTaskFile(filePath);
        }
      }
    }
  }

  isTaskFile(filename) {
    const supportedExtensions = ['.md', '.json', '.txt'];
    return supportedExtensions.some(ext => filename.endsWith(ext));
  }

  async handleNewTask(filePath) {
    console.log(`New task discovered: ${filePath}`);
    await this.processTaskFile(filePath);
  }

  async handleTaskUpdate(filePath) {
    console.log(`Task updated: ${filePath}`);
    await this.processTaskFile(filePath);
  }

  async handleTaskDeletion(filePath) {
    console.log(`Task deleted: ${filePath}`);
    // Remove from queue if it exists
    this.taskQueue = this.taskQueue.filter(task => task.filePath !== filePath);
  }

  async processTaskFile(filePath) {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      const task = await this.parseTaskFile(filePath, content);
      
      if (task) {
        // Remove existing task with same file path
        this.taskQueue = this.taskQueue.filter(t => t.filePath !== filePath);
        // Add updated task
        this.taskQueue.push(task);
        console.log(`Task processed: ${task.title}`);
      }
    } catch (error) {
      console.error(`Error processing task file ${filePath}:`, error.message);
    }
  }

  async parseTaskFile(filePath, content) {
    const ext = path.extname(filePath);
    const taskType = this.getTaskTypeFromPath(filePath);

    switch (ext) {
      case '.json':
        return this.parseJsonTask(filePath, content, taskType);
      case '.md':
        return this.parseMarkdownTask(filePath, content, taskType);
      case '.txt':
        return this.parseTextTask(filePath, content, taskType);
      default:
        console.warn(`Unsupported file type: ${ext}`);
        return null;
    }
  }

  parseJsonTask(filePath, content, taskType) {
    try {
      const data = JSON.parse(content);
      return {
        id: uuidv4(),
        filePath,
        taskType,
        title: data.title,
        description: data.description || '',
        priority: data.priority || 'medium',
        tags: data.tags || [],
        acceptanceCriteria: data.acceptance_criteria || [],
        estimatedComplexity: data.estimated_complexity || 'unknown',
        dependencies: data.dependencies || [],
        createdAt: new Date().toISOString(),
        status: 'discovered'
      };
    } catch (error) {
      console.error(`Error parsing JSON task ${filePath}:`, error.message);
      return null;
    }
  }

  parseMarkdownTask(filePath, content, taskType) {
    try {
      const { data: frontMatter, content: markdownContent } = matter(content);
      
      // Extract title from frontmatter or first header
      let title = frontMatter.title;
      if (!title) {
        const titleMatch = markdownContent.match(/^#\s+(.+)/m);
        title = titleMatch ? titleMatch[1] : path.basename(filePath, '.md');
      }

      // Parse acceptance criteria from markdown lists
      const acceptanceCriteria = this.extractAcceptanceCriteria(markdownContent);

      return {
        id: uuidv4(),
        filePath,
        taskType,
        title,
        description: markdownContent.trim(),
        priority: frontMatter.priority || 'medium',
        tags: frontMatter.tags || [],
        acceptanceCriteria,
        estimatedComplexity: frontMatter.complexity || 'unknown',
        dependencies: frontMatter.dependencies || [],
        createdAt: new Date().toISOString(),
        status: 'discovered'
      };
    } catch (error) {
      console.error(`Error parsing Markdown task ${filePath}:`, error.message);
      return null;
    }
  }

  parseTextTask(filePath, content, taskType) {
    const lines = content.split('\n').filter(line => line.trim());
    const title = lines[0] || path.basename(filePath, '.txt');
    const description = lines.slice(1).join('\n');

    return {
      id: uuidv4(),
      filePath,
      taskType,
      title,
      description,
      priority: 'medium',
      tags: [],
      acceptanceCriteria: [],
      estimatedComplexity: 'unknown',
      dependencies: [],
      createdAt: new Date().toISOString(),
      status: 'discovered'
    };
  }

  extractAcceptanceCriteria(markdownContent) {
    const criteria = [];
    const lines = markdownContent.split('\n');
    let inAcceptanceSection = false;

    for (const line of lines) {
      if (line.toLowerCase().includes('acceptance criteria') || 
          line.toLowerCase().includes('requirements')) {
        inAcceptanceSection = true;
        continue;
      }

      if (inAcceptanceSection) {
        if (line.startsWith('#')) {
          break; // Next section
        }
        if (line.match(/^[\s]*[-*+]\s+(.+)/)) {
          criteria.push(line.replace(/^[\s]*[-*+]\s+/, '').trim());
        }
      }
    }

    return criteria;
  }

  getTaskTypeFromPath(filePath) {
    const normalizedPath = path.normalize(filePath);
    if (normalizedPath.includes('feature-requests')) return 'feature';
    if (normalizedPath.includes('bugs')) return 'bug';
    if (normalizedPath.includes('improvements')) return 'improvement';
    return 'unknown';
  }

  getTaskQueue() {
    return [...this.taskQueue];
  }

  async moveTaskToCompleted(task) {
    try {
      const completedPath = path.join(
        this.config.task_folders.completed,
        path.basename(task.filePath)
      );
      
      await fs.move(task.filePath, completedPath);
      task.filePath = completedPath;
      task.status = 'completed';
      task.completedAt = new Date().toISOString();
      
      // Remove from active queue
      this.taskQueue = this.taskQueue.filter(t => t.id !== task.id);
      
      console.log(`Task moved to completed: ${task.title}`);
    } catch (error) {
      console.error(`Error moving task to completed:`, error.message);
    }
  }

  stop() {
    this.watchers.forEach(watcher => watcher.close());
    this.watchers.clear();
    console.log('Task Discovery Engine stopped');
  }
}

module.exports = TaskDiscovery;