

class GPIOController {
    constructor() {
        this.pins = {};
        this.eventSource = null;
        this.isConnected = false;
        this.monitoredPins = new Set();
        this.pwmStates = {};
        
        // DOM elements
        this.elements = {};
        
        // Constants
        // this.VALID_PINS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27];
        // this.PWM_PINS = [12, 13, 18, 19];
        this.RELAY_PIN = 18
        
        this.init();
    }
    

    init() {
        this.cacheElements();
        this.setupEventListeners();
        this.loadTheme();
        this.connectEventStream();
        this.refreshPinStatus();
        this.configurePin();
    }
    
// Cache for frequently used DOMs
    cacheElements() {
        this.elements = {
            // Header elements
            darkModeToggle: document.getElementById('darkModeToggle'),
            connectionStatus: document.getElementById('connectionStatus'),
            backendStatus: document.getElementById('backendStatus'),
            
            // Output control panel
            // outputPin: document.getElementById('outputPin'),
            // setHighBtn: document.getElementById('setHighBtn'),
            // setLowBtn: document.getElementById('setLowBtn'),
            pulseBtn: document.getElementById('pulseBtn'),
            pulseDuration: document.getElementById('pulseDuration'),
            
            // Activity log
            activityLog: document.getElementById('activityLog'),
            clearLogBtn: document.getElementById('clearLogBtn')
        };
    }

// Event Listeners
    setupEventListeners() {
        // Header controls
        this.elements.darkModeToggle.addEventListener('click', () => this.toggleTheme());
        
        // Output control
        // this.elements.outputPin.addEventListener('change', () => this.handleOutputPinChange());
        // this.elements.setHighBtn.addEventListener('click', () => this.setOutput('high'));
        // this.elements.setLowBtn.addEventListener('click', () => this.setOutput('low'));
        this.elements.pulseBtn.addEventListener('click', () => this.sendPulse());
        
        // Activity log
        this.elements.clearLogBtn.addEventListener('click', () => this.clearActivityLog());
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
    }
    
//Keyboard shorcuts
    handleKeyboard(e) {
        if (e.ctrlKey || e.metaKey) {
            switch (e.key) {
                case 'd':
                    e.preventDefault();
                    this.toggleTheme();
                    break;
            }
        }
    }
    
//Theme (Dark/Light)
    loadTheme() {
        const savedTheme = localStorage.getItem('gpio-theme') || 'light';
        document.documentElement.setAttribute('data-theme', savedTheme);
        this.updateThemeIcon(savedTheme);
    }
    
    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('gpio-theme', newTheme);
        this.updateThemeIcon(newTheme);
    }
    

    updateThemeIcon(theme) {
        const sunIcon = this.elements.darkModeToggle.querySelector('.sun-icon');
        const moonIcon = this.elements.darkModeToggle.querySelector('.moon-icon');
        
        if (theme === 'dark') {
            sunIcon.style.display = 'none';
            moonIcon.style.display = 'block';
        } else {
            sunIcon.style.display = 'block';
            moonIcon.style.display = 'none';
        }
    }
    
    
    // Connect to server-sent events stream
    connectEventStream() {
        if (this.eventSource) {
            this.eventSource.close();
        }
        
        this.eventSource = new EventSource('/api/events');
        
        this.eventSource.onopen = () => {
            this.isConnected = true;
            this.updateConnectionStatus(true);
        };
        
        this.eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleServerEvent(data);
            } catch (e) {
                console.error('Error parsing server event:', e);
            }
        };
        
        this.eventSource.onerror = () => {
            this.isConnected = false;
            this.updateConnectionStatus(false);
            
            // Attempt reconnection after delay
            setTimeout(() => {
                if (!this.isConnected) {
                    this.connectEventStream();
                }
            }, 5000);
        };
    }
    
    //Handles server sent events
    handleServerEvent(data) {
        switch (data.type) {
            case 'heartbeat':
                // Keep connection alive
                break;
            case 'error':
                this.logActivity(`Server error: ${data.message}`, 'error');
                break;
            default:
                // Regular log events
                if (data.timestamp && data.message) {
                    this.logActivity(data.message, data.level, data.timestamp);
                    
                    // Handle input events
                    if (data.level === 'input') {
                        this.logInputEvent(data.message, data.timestamp);
                    }
                }
                break;
        }
    }

    // Connection status indicator update
    updateConnectionStatus(connected, error = false) {
        const statusDot = this.elements.connectionStatus;
        const statusText = this.elements.backendStatus;
        
        statusDot.className = 'status-dot';
        
        if (error) {
            statusDot.classList.add('error');
            statusText.textContent = 'Connection Error';
        } else if (connected) {
            statusDot.classList.add('connected');
            statusText.textContent = 'Connected';
        } else {
            statusDot.classList.add('inactive');
            statusText.textContent = 'Disconnected';
        }
    }

    // Refresh-Reset Pins
    async refreshPinStatus() {
        try {
            const response = await fetch('/api/pins');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            this.pins = data.pins;
            
            // Update backend status
            this.elements.backendStatus.textContent = `Connected (${data.backend})`;
            
            // this.updatePinDisplay();
            // this.updateDropdowns();
            
        } catch (error) {
            console.error('Error refreshing pin status:', error);
            this.updateConnectionStatus(false, true);
            this.logActivity(`Failed to refresh pin status: ${error.message}`, 'error');
        }
    }
    
    
    // Configure a pin
    async configurePin() {
        const pin = this.RELAY_PIN;
        const mode = "output"; // Set up our desired pin for output
        const pull = "off";
        
        try {
            const response = await fetch('/api/mode', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ pin: parseInt(pin), mode, pull })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || `HTTP ${response.status}`);
            }
            
            await this.refreshPinStatus();
            this.logActivity(`Pin ${pin} configured as ${mode}${mode === 'input' && pull !== 'off' ? ` with pull-${pull}` : ''}`);
            
        } catch (error) {
            this.showError(`Failed to configure pin: ${error.message}`);
            this.logActivity(`Configuration failed: ${error.message}`, 'error');
        }
    }
    
    // Set output pin value
    // async setOutput(action) {
    //     const pin = this.elements.outputPin.value;
        
    //     if (!pin) {
    //         this.showError('Please select an output pin');
    //         return;
    //     }
        
    //     try {
    //         const response = await fetch('/api/write', {
    //             method: 'POST',
    //             headers: {
    //                 'Content-Type': 'application/json',
    //             },
    //             body: JSON.stringify({ pin: parseInt(pin), action })
    //         });
            
    //         if (!response.ok) {
    //             const error = await response.json();
    //             throw new Error(error.error || `HTTP ${response.status}`);
    //         }
            
    //         await this.refreshPinStatus();
            
    //     } catch (error) {
    //         this.showError(`Failed to set output: ${error.message}`);
    //         this.logActivity(`Output control failed: ${error.message}`, 'error');
    //     }
    // }
    
    // Send pulse to output pin
    async sendPulse() {
        // const pin = this.elements.outputPin.value;
        // const pin = this.RELAY_PIN
        const duration = parseFloat(this.elements.pulseDuration.value);
        // const loops = 1 
        
        if (duration < 1 || duration > 10000) {
            this.showError('Pulse duration must be between 1 and 10000 ms');
            return;
        }
        
        try {
            const response = await fetch('/api/write', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ 
                    pin: this.RELAY_PIN, // Fixed pin here
                    action: 'pulse', 
                    duration: duration,
                    loops: 1 // Don't particularly want to spam power button
                })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || `HTTP ${response.status}`);
            }
            
            // Refresh after pulse completes
            setTimeout(() => this.refreshPinStatus(), duration + 100);
            
        } catch (error) {
            this.showError(`Failed to send pulse: ${error.message}`);
            this.logActivity(`Pulse failed: ${error.message}`, 'error');
        }
    }
    
    
    // Log activity message (filtered for important events only)
    logActivity(message, level = 'info', timestamp = null) {
        // Filter out UI-only changes that aren't relevant for GPIO operations
        const uiOnlyMessages = [
            /theme changed/i,
            /activity log cleared/i,
            /clear log/i,
            /dark mode/i,
            /light mode/i
        ];
        
        // Only log errors, warnings, and GPIO-related messages
        const isImportant = level === 'error' || 
                           level === 'warning' || 
                           level === 'input' ||
                           message.toLowerCase().includes('pin') ||
                           message.toLowerCase().includes('gpio') ||
                           message.toLowerCase().includes('pwm') ||
                           message.toLowerCase().includes('reset') ||
                           message.toLowerCase().includes('configur') ||
                           message.toLowerCase().includes('monitor') ||
                           message.toLowerCase().includes('connect') ||
                           message.toLowerCase().includes('backend') ||
                           message.toLowerCase().includes('server') ||
                           message.toLowerCase().includes('failed') ||
                           message.toLowerCase().includes('error') ||
                           message.toLowerCase().includes('started') ||
                           message.toLowerCase().includes('stopped') ||
                           message.toLowerCase().includes('initializ');
        
        // Skip if it's a UI-only message
        if (!isImportant && uiOnlyMessages.some(pattern => pattern.test(message))) {
            return;
        }
        
        // Skip if it's not an important message and not an error/warning
        if (!isImportant) {
            return;
        }
        
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${level} slide-in`;
        
        const time = timestamp || new Date().toLocaleTimeString();
        logEntry.innerHTML = `
            <span class="timestamp">${time}</span>
            <span class="message">${message}</span>
        `;
        
        this.elements.activityLog.appendChild(logEntry);
        this.elements.activityLog.scrollTop = this.elements.activityLog.scrollHeight;
        
        // Remove old entries if too many
        const entries = this.elements.activityLog.children;
        if (entries.length > 100) {
            entries[0].remove();
        }
    }
    
    // Log input event to input monitor
    logInputEvent(message, timestamp) {
        if (this.elements.inputEventLog.children.length === 0) {
            this.elements.inputEventLog.innerHTML = ''; // Clear any placeholder text
        }
        
        const logEntry = document.createElement('div');
        logEntry.className = 'log-entry input slide-in';
        logEntry.innerHTML = `
            <span class="timestamp">${timestamp}</span>
            <span class="message">${message}</span>
        `;
        
        this.elements.inputEventLog.appendChild(logEntry);
        this.elements.inputEventLog.scrollTop = this.elements.inputEventLog.scrollHeight;
        
        // Remove old entries if too many
        const entries = this.elements.inputEventLog.children;
        if (entries.length > 50) {
            entries[0].remove();
        }
    }
    
    // Clear activity log
    clearActivityLog() {
        this.elements.activityLog.innerHTML = '';
        // Don't log the clearing action itself since it's UI-only
    }
    
    // Show error message
    showError(message) {
        this.logActivity(`Error: ${message}`, 'error');
        
        // You could also show a toast notification here
        console.error('GPIO Controller Error:', message);
    }
    
    // Cleanup resources when page unloads
    cleanup() {
        if (this.eventSource) {
            this.eventSource.close();
        }
    }
}

// Initialize the GPIO Controller when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const controller = new GPIOController();
    
    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
        controller.cleanup();
    });
    
    // Refresh pin status periodically
    setInterval(() => {
        if (controller.isConnected) {
            controller.refreshPinStatus();
        }
    }, 5000);
    
    // Make controller available globally for debugging
    window.gpioController = controller;
});

// Service Worker registration for PWA (optional)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        // Service worker could be added here for offline functionality
    });
}
