const fs = require('fs-extra');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

class TaskCreator {
  constructor(config) {
    this.config = config;
    this.taskFolders = config.task_folders;
    this.creationPrompts = this.initializeCreationPrompts();
    this.ideaCategories = this.initializeIdeaCategories();
  }

  initializeCreationPrompts() {
    return {
      feature: [
        "What new functionality could improve user experience?",
        "What features do similar systems have that we're missing?",
        "What repetitive tasks could we automate for users?",
        "What integrations would add value to the system?",
        "What analytics or insights could we provide to users?"
      ],
      improvement: [
        "What parts of the system could be made faster?",
        "What areas have poor user experience that could be improved?",
        "What code could be refactored for better maintainability?",
        "What security vulnerabilities should we address?",
        "What performance bottlenecks could be optimized?"
      ],
      bug: [
        "What edge cases might not be properly handled?",
        "What error scenarios could cause system failures?",
        "What user inputs might break the system?",
        "What race conditions or timing issues could occur?",
        "What accessibility issues might exist?"
      ]
    };
  }

  initializeIdeaCategories() {
    return {
      user_experience: {
        weight: 0.3,
        keywords: ['user', 'interface', 'experience', 'usability', 'accessibility'],
        prompts: [
          "How can we make the interface more intuitive?",
          "What would reduce the number of steps for common tasks?",
          "How can we better guide new users?",
          "What accessibility improvements are needed?"
        ]
      },
      automation: {
        weight: 0.25,
        keywords: ['automate', 'workflow', 'process', 'efficiency'],
        prompts: [
          "What manual processes could be automated?",
          "What workflows could be streamlined?",
          "What repetitive tasks frustrate users?",
          "How can we reduce cognitive load?"
        ]
      },
      integration: {
        weight: 0.2,
        keywords: ['integrate', 'api', 'external', 'service', 'sync'],
        prompts: [
          "What external services should we integrate with?",
          "What APIs could provide valuable data?",
          "How can we better sync with existing tools?",
          "What import/export features are missing?"
        ]
      },
      performance: {
        weight: 0.15,
        keywords: ['performance', 'speed', 'optimization', 'scalability'],
        prompts: [
          "What operations are too slow?",
          "What could be cached for better performance?",
          "How can we handle larger datasets?",
          "What could be processed in the background?"
        ]
      },
      analytics: {
        weight: 0.1,
        keywords: ['analytics', 'insights', 'reports', 'dashboard', 'metrics'],
        prompts: [
          "What insights would be valuable to users?",
          "What metrics should we track and display?",
          "What reports would help decision-making?",
          "How can we visualize data better?"
        ]
      }
    };
  }

  async generateTaskIdeas(count = 5, category = null, priority = 'medium') {
    console.log(`Generating ${count} task ideas...`);
    
    const ideas = [];
    const selectedCategories = category ? 
      [this.ideaCategories[category]] : 
      Object.values(this.ideaCategories);

    for (let i = 0; i < count; i++) {
      const randomCategory = this.selectRandomCategory(selectedCategories);
      const idea = await this.generateSingleIdea(randomCategory, priority);
      if (idea) {
        ideas.push(idea);
      }
    }

    return ideas;
  }

  selectRandomCategory(categories) {
    const totalWeight = categories.reduce((sum, cat) => sum + cat.weight, 0);
    let random = Math.random() * totalWeight;
    
    for (const category of categories) {
      random -= category.weight;
      if (random <= 0) {
        return category;
      }
    }
    
    return categories[0]; // Fallback
  }

  async generateSingleIdea(category, priority) {
    const prompts = category.prompts;
    const selectedPrompt = prompts[Math.floor(Math.random() * prompts.length)];
    
    // Generate idea based on category and existing system knowledge
    const idea = await this.createIdeaFromPrompt(selectedPrompt, category, priority);
    
    return idea;
  }

  async createIdeaFromPrompt(prompt, category, priority) {
    // This would ideally use an AI service to generate creative ideas
    // For now, we'll use predefined templates with variations
    
    const ideaTemplates = this.getIdeaTemplates(category);
    const template = ideaTemplates[Math.floor(Math.random() * ideaTemplates.length)];
    
    const idea = {
      id: uuidv4(),
      title: template.title,
      description: template.description,
      category: category,
      priority: priority,
      type: template.type || 'feature',
      tags: template.tags || [],
      acceptanceCriteria: template.acceptanceCriteria || [],
      estimatedComplexity: template.complexity || 'medium',
      createdAt: new Date().toISOString(),
      source: 'task-creator',
      inspiringPrompt: prompt
    };

    return idea;
  }

  getIdeaTemplates(category) {
    const templates = {
      user_experience: [
        {
          title: "Dark mode theme support",
          description: "Add a dark mode theme option to reduce eye strain and provide a modern interface option for users who prefer it.",
          type: "feature",
          tags: ["ui", "theme", "accessibility"],
          complexity: "medium",
          acceptanceCriteria: [
            "Users can toggle between light and dark themes",
            "Theme preference is saved and persists across sessions",
            "All UI components work properly in both themes",
            "System respects user's OS theme preference by default"
          ]
        },
        {
          title: "Keyboard shortcuts for common actions",
          description: "Implement keyboard shortcuts for frequently used actions to improve power user efficiency.",
          type: "feature", 
          tags: ["accessibility", "efficiency", "shortcuts"],
          complexity: "medium",
          acceptanceCriteria: [
            "Common actions have intuitive keyboard shortcuts",
            "Shortcuts are displayed in tooltips and help documentation",
            "Shortcuts work consistently across different pages",
            "Users can customize shortcuts for their preferences"
          ]
        },
        {
          title: "Improved error messages with actionable guidance",
          description: "Replace generic error messages with specific, actionable guidance that helps users understand and resolve issues.",
          type: "improvement",
          tags: ["ux", "errors", "help"],
          complexity: "medium",
          acceptanceCriteria: [
            "Error messages explain what went wrong in plain language",
            "Each error provides specific steps to resolve the issue",
            "Error messages include links to relevant help documentation",
            "Critical errors are highlighted appropriately"
          ]
        }
      ],
      automation: [
        {
          title: "Automated task scheduling based on patterns",
          description: "Analyze user task creation patterns and suggest optimal scheduling for recurring or similar tasks.",
          type: "feature",
          tags: ["automation", "ml", "scheduling"],
          complexity: "high",
          acceptanceCriteria: [
            "System identifies recurring task patterns",
            "Suggests optimal scheduling based on historical data",
            "Users can accept, modify, or decline scheduling suggestions",
            "Learning improves over time with user feedback"
          ]
        },
        {
          title: "Bulk operations for task management",
          description: "Allow users to perform operations on multiple tasks at once to improve efficiency.",
          type: "feature",
          tags: ["efficiency", "bulk-operations"],
          complexity: "medium",
          acceptanceCriteria: [
            "Users can select multiple tasks at once",
            "Bulk actions include status changes, priority updates, and assignments",
            "Operations show progress and can be cancelled",
            "Undo functionality for bulk operations"
          ]
        },
        {
          title: "Smart task prioritization suggestions",
          description: "Use task metadata and deadlines to suggest optimal task prioritization for users.",
          type: "feature",
          tags: ["ai", "prioritization", "productivity"],
          complexity: "high",
          acceptanceCriteria: [
            "Algorithm considers deadlines, dependencies, and estimated effort",
            "Suggestions are presented in an easy-to-understand format",
            "Users can override suggestions while keeping the reasoning visible",
            "System learns from user prioritization decisions"
          ]
        }
      ],
      integration: [
        {
          title: "GitHub integration for automatic task creation",
          description: "Automatically create tasks from GitHub issues, pull requests, and project milestones.",
          type: "feature",
          tags: ["integration", "github", "automation"],
          complexity: "high",
          acceptanceCriteria: [
            "Connect to GitHub repositories via OAuth",
            "Sync issues as tasks with status updates",
            "Create tasks from PR reviews and comments",
            "Bidirectional sync maintains consistency"
          ]
        },
        {
          title: "Slack notifications for task updates",
          description: "Send configurable Slack notifications for important task status changes and deadlines.",
          type: "feature",
          tags: ["integration", "slack", "notifications"],
          complexity: "medium",
          acceptanceCriteria: [
            "Users can configure which events trigger notifications",
            "Notifications include relevant task details and actions",
            "Team channels can receive task summaries",
            "Direct message options for personal tasks"
          ]
        },
        {
          title: "Calendar integration for deadline management",
          description: "Sync task deadlines with popular calendar applications and show scheduling conflicts.",
          type: "feature",
          tags: ["integration", "calendar", "scheduling"],
          complexity: "high",
          acceptanceCriteria: [
            "Integration with Google Calendar, Outlook, and Apple Calendar",
            "Task deadlines appear as calendar events",
            "Scheduling conflict detection and warnings",
            "Automatic time blocking for estimated task duration"
          ]
        }
      ],
      performance: [
        {
          title: "Implement database query optimization",
          description: "Analyze and optimize slow database queries to improve overall system response times.",
          type: "improvement",
          tags: ["performance", "database", "optimization"],
          complexity: "high",
          acceptanceCriteria: [
            "Identify queries taking longer than 100ms",
            "Add appropriate database indexes",
            "Implement query result caching where beneficial",
            "Monitor and alert on query performance degradation"
          ]
        },
        {
          title: "Add pagination for large data sets",
          description: "Implement efficient pagination to handle large lists of tasks and improve page load times.",
          type: "improvement",
          tags: ["performance", "pagination", "scalability"],
          complexity: "medium",
          acceptanceCriteria: [
            "Large lists load quickly with pagination",
            "Users can adjust page size preferences",
            "Search and filtering work across paginated results",
            "Pagination state is preserved during navigation"
          ]
        }
      ],
      analytics: [
        {
          title: "Task completion analytics dashboard",
          description: "Provide insights into task completion patterns, productivity trends, and team performance metrics.",
          type: "feature",
          tags: ["analytics", "dashboard", "insights"],
          complexity: "high",
          acceptanceCriteria: [
            "Visual charts showing completion rates over time",
            "Breakdown by task type, priority, and assignee",
            "Identify bottlenecks and productivity patterns",
            "Exportable reports for management review"
          ]
        },
        {
          title: "Time tracking and estimation accuracy",
          description: "Track actual time spent on tasks versus estimates to improve future planning accuracy.",
          type: "feature",
          tags: ["analytics", "time-tracking", "estimation"],
          complexity: "medium",
          acceptanceCriteria: [
            "Users can log time spent on tasks",
            "Compare actual vs estimated time",
            "Improve estimation accuracy over time",
            "Generate time reports for billing or analysis"
          ]
        }
      ]
    };

    return templates[category.name] || templates.user_experience;
  }

  async createTasksFromIdeas(ideas) {
    const createdTasks = [];
    
    for (const idea of ideas) {
      try {
        const task = await this.createTaskFromIdea(idea);
        if (task) {
          createdTasks.push(task);
        }
      } catch (error) {
        console.error(`Error creating task from idea "${idea.title}":`, error.message);
      }
    }
    
    return createdTasks;
  }

  async createTaskFromIdea(idea) {
    const taskFolder = this.getTaskFolder(idea.type);
    const fileName = this.generateFileName(idea.title);
    const filePath = path.join(taskFolder, fileName);
    
    const taskContent = this.generateTaskContent(idea);
    
    await fs.ensureDir(taskFolder);
    await fs.writeFile(filePath, taskContent);
    
    console.log(`Created task file: ${filePath}`);
    
    return {
      ...idea,
      filePath,
      status: 'created'
    };
  }

  getTaskFolder(taskType) {
    switch (taskType) {
      case 'bug':
        return this.taskFolders.bugs;
      case 'improvement':
        return this.taskFolders.improvements;
      case 'feature':
      default:
        return this.taskFolders.feature_requests;
    }
  }

  generateFileName(title) {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .substring(0, 50) + '.md';
  }

  generateTaskContent(idea) {
    const dependencies = idea.dependencies?.map(dep => `"${dep}"`).join(', ') || '';
    
    return `---
title: ${idea.title}
priority: ${idea.priority}
tags: ${JSON.stringify(idea.tags)}
complexity: ${idea.estimatedComplexity}
dependencies: [${dependencies}]
created_by: task-creator
created_at: ${idea.createdAt}
source_prompt: ${idea.inspiringPrompt}
---

# ${idea.title}

${idea.description}

## Acceptance Criteria
${idea.acceptanceCriteria.map((criteria, i) => `${i + 1}. ${criteria}`).join('\n')}

## Implementation Notes
- Category: ${idea.category}
- Estimated Complexity: ${idea.estimatedComplexity}
- Priority: ${idea.priority}

## Value Proposition
This feature addresses the need for ${idea.category} improvements and will enhance the overall system capability.

---
*Generated by Task Creator - ${idea.createdAt}*
`;
  }

  async generateDailyTaskSuggestions() {
    console.log('Generating daily task suggestions...');
    
    // Generate a mix of different types
    const suggestions = await Promise.all([
      this.generateTaskIdeas(2, 'user_experience', 'medium'),
      this.generateTaskIdeas(1, 'automation', 'high'),
      this.generateTaskIdeas(1, 'integration', 'low'),
      this.generateTaskIdeas(1, 'performance', 'high')
    ]);
    
    const allSuggestions = suggestions.flat();
    
    // Create task files
    const createdTasks = await this.createTasksFromIdeas(allSuggestions);
    
    console.log(`Generated ${createdTasks.length} daily task suggestions`);
    return createdTasks;
  }

  async generateThematicTasks(theme, count = 3) {
    console.log(`Generating ${count} tasks for theme: ${theme}`);
    
    const themeMapping = {
      'security': 'user_experience',
      'performance': 'performance', 
      'user-experience': 'user_experience',
      'automation': 'automation',
      'integrations': 'integration',
      'analytics': 'analytics'
    };
    
    const category = themeMapping[theme] || 'user_experience';
    const ideas = await this.generateTaskIdeas(count, category, 'medium');
    const createdTasks = await this.createTasksFromIdeas(ideas);
    
    console.log(`Generated ${createdTasks.length} themed tasks for: ${theme}`);
    return createdTasks;
  }

  async generateBasedOnSystemAnalysis() {
    // This would analyze the current system to identify gaps
    console.log('Analyzing system for improvement opportunities...');
    
    const analysisBasedIdeas = [
      {
        id: uuidv4(),
        title: "Add comprehensive error logging system",
        description: "Implement structured error logging to help debug issues and monitor system health in production.",
        category: 'performance',
        priority: 'high',
        type: 'improvement',
        tags: ['logging', 'monitoring', 'debugging'],
        acceptanceCriteria: [
          "All errors are logged with contextual information",
          "Log levels can be configured per environment", 
          "Integration with external logging services",
          "Log rotation and cleanup policies"
        ],
        estimatedComplexity: 'medium',
        createdAt: new Date().toISOString(),
        source: 'system-analysis',
        inspiringPrompt: "What system monitoring capabilities are missing?"
      }
    ];
    
    const createdTasks = await this.createTasksFromIdeas(analysisBasedIdeas);
    
    console.log(`Generated ${createdTasks.length} system-analysis based tasks`);
    return createdTasks;
  }
}

module.exports = TaskCreator;