# Automated Development System (ADS)

An intelligent, self-managing development system that discovers feature requests, breaks down complex tasks, and implements features autonomously using Claude Code.

## 🚀 Overview

ADS is a revolutionary development pipeline that:

- **Discovers** feature requests from designated folders automatically
- **Analyzes** task complexity with intelligent scoring  
- **Slices** complex tasks into manageable sub-tasks
- **Creates** new feature ideas proactively
- **Implements** features using Claude Code integration
- **Manages** token limits to maximize Claude subscription value
- **Supports** multiple projects without requiring changes to existing codebases
- **Uses** git worktrees for concurrent task development
- **Reviews** code with multi-agent systems (planned)
- **Deploys** via automated PR creation and testing

## 🏗️ Architecture

### Core Components

#### 1. Task Discovery Engine
- **File Watchers**: Monitor task folders for new requests
- **Format Support**: Markdown, JSON, and plain text task files
- **Real-time Processing**: Automatic task queue updates

#### 2. Task Creator Agent
- **Idea Generation**: Creates new feature requests proactively
- **Category-based**: Focuses on UX, automation, integration, performance, analytics
- **Pattern Learning**: Adapts to project needs and user feedback

#### 3. Task Slicer Agent (Scrum Lead)
- **Complexity Analysis**: Evaluates implementation difficulty
- **Smart Slicing**: Breaks down complex tasks using multiple strategies
- **Dependency Mapping**: Ensures proper task ordering

#### 4. Complexity Scoring System
- **Multi-factor Analysis**: Implementation effort, risk, testing, user impact
- **Approval Thresholds**: Automatic, email, or manual approval gates
- **Learning Algorithm**: Improves accuracy over time

#### 5. Claude Code Integration
- **Automated Implementation**: Executes tasks via structured prompts
- **Error Handling**: Retry logic with exponential backoff
- **Quality Assurance**: Pre-deployment testing integration

#### 6. Git & PR Management
- **Branch Management**: Automatic feature branch creation
- **Pull Requests**: Automated PR creation with detailed descriptions
- **Code Review**: Integration with GitHub for review workflows
- **Testing**: Automated test execution before PR creation

#### 7. Email Management
- **Approval Workflows**: Email-based approval for complex tasks
- **Notifications**: Progress updates and system status alerts
- **Interactive Responses**: Process email replies for decision making

#### 8. Token Management
- **Usage Tracking**: Real-time monitoring of token consumption
- **Limit Detection**: Automatic detection when approaching limits
- **Smart Recovery**: Intelligent cooldown and retry strategies
- **Optimization**: Task scheduling to maximize token efficiency

#### 9. Project Management
- **Multi-Project Support**: Work on multiple projects seamlessly
- **Auto-Discovery**: Detect project types and requirements automatically
- **Zero-Config**: No changes needed to existing projects
- **Compatibility Layer**: Supports Node.js, Python, Java, Hubitat, and more

#### 10. Git Worktrees (New!)
- **Concurrent Development**: Multiple tasks in parallel without conflicts
- **Isolation**: Each task gets its own working directory
- **Automatic Cleanup**: Worktrees removed after task completion
- **Fallback Support**: Traditional branching if worktrees unavailable

## 📂 Project Structure

```
automated-development-system/
├── src/
│   ├── engines/
│   │   ├── TaskDiscovery.js      # File watching and task parsing
│   │   ├── TaskCreator.js        # AI-driven feature idea generation
│   │   ├── TaskSlicer.js         # Complex task breakdown
│   │   ├── ComplexityScoring.js  # Task complexity analysis
│   │   ├── ClaudeCodeIntegration.js # Claude Code execution
│   │   ├── GitIntegration.js     # Git and PR management
│   │   └── EmailManager.js       # Email notifications and approvals
│   ├── config/
│   │   └── ConfigManager.js      # Configuration management
│   ├── cli/
│   │   └── discover.js           # CLI tools for manual operations
│   └── index.js                  # Main ADS orchestrator
├── server/tasks/
│   ├── feature-requests/         # New feature requests
│   ├── bugs/                     # Bug reports
│   ├── improvements/             # Enhancement requests
│   └── completed/                # Completed tasks archive
├── config/
│   └── ads-config.json           # System configuration
├── tests/                        # Test suite (planned)
└── README.md
```

## 🚦 Getting Started

### Prerequisites

- **Node.js** (v16 or higher)
- **Claude Code CLI** installed and configured
- **Git** for version control
- **GitHub CLI** (optional, for enhanced PR management)
- **SMTP server** (optional, for email notifications)

### Installation

1. **Clone and Install**
   ```bash
   git clone <repository-url>
   cd automated-development-system
   npm install
   ```

2. **Configure Environment**
   ```bash
   # Email notifications (optional)
   export SMTP_HOST=your-smtp-server
   export SMTP_USER=your-email
   export SMTP_PASSWORD=your-password
   export ADS_EMAIL_RECIPIENT=developer@yourcompany.com
   
   # GitHub integration (optional)
   gh auth login
   ```

3. **Configure ADS**
   Edit `config/ads-config.json` to customize:
   - Task folders and approval thresholds
   - Claude Code settings and timeouts
   - Git integration preferences
   - Agent enablement options

### Quick Start

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Discover Your Projects**
   ```bash
   # List all detected projects
   npm run project list
   
   # Analyze a specific project (e.g., Hubitat, meal-plan, email-service)
   npm run project analyze hubitat
   
   # Switch to a project
   npm run project switch meal-plan
   ```

3. **Start the System**
   ```bash
   npm start
   ```

4. **Create a Task**
   Add a markdown file to your project's task folder:
   ```markdown
   ---
   title: Add user authentication
   priority: high
   tags: [security, auth]
   complexity: medium
   ---
   
   # User Authentication System
   
   Implement secure user login and registration.
   
   ## Acceptance Criteria
   - Users can register with email/password
   - Secure password hashing (bcrypt)
   - JWT-based session management
   - Password reset functionality
   ```

3. **Monitor Progress**
   ```bash
   # View discovered tasks
   npm run discover scan
   
   # Analyze specific task
   npm run discover analyze user-auth.md
   
   # Check system status
   npm run discover status
   ```

## 🎛️ Configuration

### Task Complexity Thresholds

```json
{
  "approval_thresholds": {
    "auto_implement": 25,    // Auto-implement below this score
    "email_approval": 50,    // Require email approval up to this score
    "manual_only": 75        // Require manual approval above this score
  }
}
```

### Task Slicing Settings

```json
{
  "task_slicing": {
    "threshold": 30,         // Slice tasks above this complexity
    "max_depth": 3,          // Maximum recursion depth
    "min_task_size": 5       // Minimum complexity for sub-tasks
  }
}
```

### Task Creation Configuration

```json
{
  "task_creation": {
    "daily_generation": true,
    "generation_count": 5,
    "auto_generation_threshold": 3,
    "categories": ["user_experience", "automation", "integration"]
  }
}
```

## 🏆 Project Compatibility

### Supported Project Types

ADS works with **any existing project** without requiring changes:

#### **Node.js Projects** ✅
- Automatic `package.json` detection
- NPM script integration (`npm test`, `npm run build`)
- Dependency management
- ESLint/Prettier support

#### **Hubitat Projects** 🏠
- Groovy app and driver development
- Package manifest handling
- No local execution (deployed to hub)
- Custom build commands for validation

#### **Email Service Projects** 📧
- SMTP configuration detection
- Email template management
- Service integration testing
- Authentication setup

#### **Meal Planning Projects** 🍽️
- Recipe management features
- Meal scheduling capabilities
- Shopping list generation
- Nutritional analysis

#### **Python Projects** 🐍
- `requirements.txt` and `setup.py` support
- Virtual environment handling
- Pytest integration
- Package structure detection

#### **Java Projects** ☕
- Maven (`pom.xml`) and Gradle support
- JUnit test execution
- Build lifecycle integration
- Multi-module project support

### Zero-Configuration Setup

1. **Auto-Discovery**: ADS scans for projects in common locations
2. **Type Detection**: Identifies project type from file patterns
3. **Command Extraction**: Reads build scripts from `package.json`, `pom.xml`, etc.
4. **Task Folder Creation**: Sets up task directories automatically
5. **Compatibility Analysis**: Determines what features are available

### Manual Project Addition

```bash
# Add any project manually
npm run project add my-custom-project /path/to/project

# Analyze compatibility
npm run project analyze my-custom-project

# Set up ADS integration
npm run project setup my-custom-project
```

## 🎯 Token Optimization

### Maximize Your Claude Subscription

ADS intelligently manages token usage to get maximum value:

#### **Smart Token Tracking**
- Real-time usage monitoring
- Daily/hourly limit tracking
- Request rate limiting
- Automatic cooldown periods

#### **Intelligent Task Scheduling**
- Prioritizes simple tasks when approaching limits
- Estimates token cost before execution
- Queues complex tasks for optimal timing
- Balances workload across time periods

#### **Usage Analytics**
```bash
# Check current token status
npm run discover status

# View detailed usage breakdown
tail -f logs/token-usage.json
```

#### **Configurable Limits**
```json
{
  "token_limits": {
    "daily": 150000,      // Conservative daily limit
    "hourly": 10000,      // Hourly rate limit
    "rpm": 20,            // Requests per minute
    "cooldown_minutes": 60 // Recovery period
  }
}
```

#### **Recovery Strategies**
- Automatic detection of rate limits
- Intelligent backoff and retry
- Graceful degradation when limits hit
- Resume processing when limits reset

## 🔧 Task File Formats

### Markdown Format
```markdown
---
title: Feature name
priority: high|medium|low
tags: [tag1, tag2]
complexity: low|medium|high
dependencies: [other-task-1, other-task-2]
---

# Feature Description

Detailed description of what needs to be implemented.

## Acceptance Criteria
1. Specific requirement one
2. Specific requirement two
3. Specific requirement three

## Additional Context
Any extra information, mockups, or references.
```

### JSON Format
```json
{
  "title": "Feature name",
  "description": "Detailed description",
  "priority": "high",
  "tags": ["tag1", "tag2"],
  "acceptance_criteria": [
    "Requirement one",
    "Requirement two"
  ],
  "estimated_complexity": "medium",
  "dependencies": []
}
```

## 🤖 Agent Workflows

### Task Creator Agent
1. **Idea Generation**: Creates feature suggestions based on categories
2. **System Analysis**: Identifies gaps in current functionality
3. **User Pattern Analysis**: Learns from existing task patterns
4. **Priority Assignment**: Scores ideas based on potential impact

### Task Slicer Agent  
1. **Complexity Assessment**: Analyzes task scope and difficulty
2. **Slicing Strategy Selection**: Chooses optimal breakdown approach
3. **Sub-task Creation**: Generates implementable pieces
4. **Dependency Management**: Orders tasks for optimal execution

### Implementation Workflow
1. **Task Discovery**: New tasks detected and queued
2. **Complexity Analysis**: Automatic scoring and categorization
3. **Slicing Decision**: Complex tasks broken into sub-tasks
4. **Approval Process**: Based on complexity thresholds
5. **Implementation**: Claude Code execution with error handling
6. **Quality Assurance**: Automated testing and validation
7. **Pull Request**: Automated PR creation with review requests
8. **Deployment**: Merge after approval and successful tests

## 📊 Monitoring & Analytics

### System Status
```bash
npm run discover status
```

### Task Analysis
```bash
npm run discover analyze <task-file>
```

### Email Notifications
- Task completion status
- Error notifications
- Approval requests
- Daily summaries

## 🛡️ Safety & Controls

### Approval Gates
- **Complexity-based**: Automatic approval only for simple tasks
- **Human Override**: Manual approval for high-risk changes
- **Email Workflows**: Interactive approval via email responses

### Rollback Mechanisms
- **Git Integration**: All changes in feature branches
- **Automated Testing**: Pre-deployment validation
- **Manual Intervention**: Emergency stop capabilities

### Risk Mitigation
- **Sandbox Testing**: Isolated implementation environment
- **Incremental Deployment**: Feature flags and gradual rollout
- **Monitoring**: Comprehensive logging and alerting

## 🚀 Future Enhancements

### Phase 2: Multi-Agent Code Review
- **Security Agent**: Vulnerability scanning and security review
- **Performance Agent**: Performance impact analysis
- **Quality Agent**: Code style and maintainability checks
- **Functional Agent**: Business logic and requirement validation

### Phase 3: Self-Improvement
- **Meta-Learning**: ADS analyzes and improves its own codebase
- **Performance Optimization**: Self-identifies bottlenecks
- **Feature Enhancement**: Generates improvement tasks for itself

### Phase 4: Advanced Intelligence
- **Predictive Scheduling**: Optimal task ordering based on historical data
- **Dynamic Configuration**: Self-adjusting parameters based on success rates
- **Cross-Project Learning**: Knowledge sharing between ADS instances

## 🤝 Contributing

ADS is designed to work on itself! It can:
- Generate improvement tasks for its own codebase
- Implement new features autonomously
- Create pull requests for human review
- Learn from feedback to improve future implementations

### Manual Contributions
1. Fork the repository
2. Create feature tasks in `server/tasks/feature-requests/`
3. Let ADS implement them, or implement manually
4. Submit pull requests for review

## 📄 License

MIT License - See LICENSE file for details.

## 🆘 Support

### Configuration Issues
Check `config/ads-config.json` for proper setup and ensure all required services are configured.

### Claude Code Integration
Ensure Claude Code CLI is properly installed and authenticated:
```bash
claude-code --version
claude-code auth status
```

### Email Notifications
Verify SMTP settings and test email connectivity. ADS will fall back to console logging if email is not configured.

### Git Integration
Ensure GitHub CLI is authenticated for enhanced PR management:
```bash
gh auth status
```

---

**ADS transforms development from reactive task completion to proactive feature creation and autonomous implementation. Welcome to the future of software development! 🚀**